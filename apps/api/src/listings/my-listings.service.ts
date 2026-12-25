import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { firstUnit, floorsFit, LISTING_LISTS, type ListingKind, listingMissing, listingNotAsked, type ListingPurpose, type PropertyForm, purposeFits } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { encryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { FreeListingsService, takePlace } from './free-listings.service.js';
import type { ListingBody } from './listing-body.js';
import { type ListingState, stateWhere, UNDECIDED } from './listing-life.js';
import { mayAdd, refuse } from './listing-refusal.js';
import { FULL, LINE, type ListingFull, listingFull, type ListingLine, listingLine, type ListingRow } from './listing-view.js';

/** Drafts one member may have at a time: nobody needs more, and nothing can be flooded. */
const MOST_DRAFTS = 20;

/** "Apni property daalna" (Common p3, P5 Bechna; Phase 3.2): the member's own properties, from the first tap to "sent". */
@Injectable()
export class MyListingsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly free: FreeListingsService,
  ) {}

  async list(member: AuthMember, input: ListQuery & { status?: ListingState }): Promise<ListPage<ListingLine>> {
    const now = new Date();
    const where = { ownerId: member.userId, deletedAt: null, ...(input.status ? stateWhere(input.status, now) : {}) };
    return this.database.run(actorOf(member), async (db) => {
      const page = await readListPage(
        member.role,
        input,
        'desc',
        ({ where: from, ...rest }) => db.listing.findMany({ where: { AND: [where, from] }, ...rest, include: LINE }),
        () => db.listing.count({ where }),
      );
      return { ...page, items: page.items.map((row) => listingLine(this.config.hashSecret, row, now)) };
    });
  }

  async one(member: AuthMember, id: string): Promise<ListingFull> {
    return this.database.run(actorOf(member), async (db) => listingFull(this.config.hashSecret, await ownListing(db, member, id), new Date()));
  }

  /** The first tap: what kind of property. From here on everything is saved by itself. */
  async start(member: AuthMember, input: { purpose: ListingPurpose; typeId: string }): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      await this.roomForDraft(db, member);
      const form = fits(input.purpose, await this.entry(db, input.typeId, 'PROPERTY'));
      // The member's own city stands there already, when Aangan works in it.
      const { city } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true } });
      const own = city ? await db.listEntry.findFirst({ where: { kind: 'CITY', hiddenAt: null, nameEn: { equals: city, mode: 'insensitive' } }, select: { id: true } }) : null;
      return db.listing.create({ data: { ownerId: member.userId, ...input, cityId: own?.id ?? null, unit: firstUnit(form), step: 'place' }, select: { id: true } });
    });
  }

  async save(member: AuthMember, id: string, { step, address, survey, pin, ...body }: ListingBody): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const old = await ownListing(db, member, id);
      if (old.status !== 'DRAFT') throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      // What was hidden by Super Admin meanwhile stays where it already is, but cannot be chosen again.
      const type = body.typeId && body.typeId !== old.typeId ? await this.entry(db, body.typeId, 'PROPERTY') : old.type;
      const purpose = body.purpose ?? (old.purpose as ListingPurpose);
      if (type) fits(purpose, type);
      // The price of a sale is not the rent of a month.
      const turned = purpose === old.purpose ? {} : { price: body.price ?? null, deposit: body.deposit ?? null };
      if (body.cityId && body.cityId !== old.cityId) await this.entry(db, body.cityId, 'CITY');
      const cityId = body.cityId === undefined ? old.cityId : body.cityId;
      if (body.areaId && body.areaId !== old.areaId) await this.entry(db, body.areaId, 'AREA', cityId);
      // Another city: the area belonged to the old one.
      const moved = cityId !== old.cityId && !body.areaId ? { areaId: null } : {};
      const { count } = await db.listing.updateMany({
        where: { id, ownerId: member.userId, status: 'DRAFT', deletedAt: null },
        data: { ...body, ...turned, ...moved, ...(pin === undefined ? {} : { lat: pin?.lat ?? null, lng: pin?.lng ?? null }), ...(step ? { step } : {}), ...this.sealed(address, survey) },
      });
      if (count === 0) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
    });
  }

  /**
   * "Send": complete, with only the answers that belong to this kind of property, and one of the free places is open. Aangan
   * checks it before anybody sees it (V3-3).
   */
  async send(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const most = await this.free.of(member);
    await this.database.run(actorOf(member), async (db) => {
      const row = await ownListing(db, member, id);
      const fields = listingFull(this.config.hashSecret, row, new Date());
      if (listingMissing(fields).length > 0 || !floorsFit(fields)) throw refuse('LISTING_NOT_COMPLETE', HttpStatus.CONFLICT);
      if (row.status === 'DRAFT') await takePlace(db, member, most);
      const { count } = await db.listing.updateMany({
        where: { id, ownerId: member.userId, status: 'DRAFT', deletedAt: null },
        data: { ...others(fields), ...(row.areaId ? { areaText: null } : {}), status: 'WAITING', sentAt: new Date(), rejectReason: null },
      });
      if (count === 0) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      await ownerLog(db, member, 'listing.send', id);
    });
  }

  /** "Edit" of one that was sent, is Live, was refused or sold: a draft again, and Aangan checks it after it is sent again. */
  async reopen(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await ownListing(db, member, id);
      const { count } = await db.listing.updateMany({ where: { id, ownerId: member.userId, status: { not: 'DRAFT' }, deletedAt: null }, data: { status: 'DRAFT', sentAt: null, step: 'type', ...UNDECIDED } });
      if (count > 0) await ownerLog(db, member, 'listing.reopen', id);
    });
  }

  /** "Make a copy": a new draft with the same answers, for the next flat in the same building. */
  async copy(member: AuthMember, id: string): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      await ownListing(db, member, id);
      const answers = await db.listing.findUniqueOrThrow({ where: { id }, omit: { id: true, status: true, step: true, sentAt: true, rejectReason: true, createdAt: true, updatedAt: true } });
      await this.roomForDraft(db, member);
      return db.listing.create({ data: { ...answers, ...UNDECIDED, step: 'type' }, select: { id: true } });
    });
  }

  /** Taken away by the owner; the row stays in the database. */
  async remove(member: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      await ownListing(db, member, id);
      const { count } = await db.listing.updateMany({ where: { id, ownerId: member.userId, deletedAt: null }, data: { deletedAt: new Date() } });
      if (count > 0) await ownerLog(db, member, 'listing.remove', id);
    });
  }

  private async entry(db: Db, id: string, kind: 'PROPERTY' | 'CITY' | 'AREA', parentId: string | null = null): Promise<{ form: string | null }> {
    const entry = await db.listEntry.findFirst({ where: { id, kind, parentId, hiddenAt: null }, select: { form: true } });
    if (!entry) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
    return entry;
  }

  private async roomForDraft(db: Db, member: AuthMember): Promise<void> {
    if ((await db.listing.count({ where: { ownerId: member.userId, status: 'DRAFT', deletedAt: null } })) >= MOST_DRAFTS) throw refuse('LISTING_DRAFTS_FULL', HttpStatus.CONFLICT);
  }

  /** Only the owner and Aangan read these two. */
  private sealed(address?: string | null, survey?: string | null): { addressEncrypted?: string | null; surveyEncrypted?: string | null } {
    const seal = (what: 'address' | 'survey', text: string | null) => (text ? encryptText(this.config.hashSecret, `listing-${what}`, text) : null);
    return { ...(address === undefined ? {} : { addressEncrypted: seal('address', address) }), ...(survey === undefined ? {} : { surveyEncrypted: seal('survey', survey) }) };
  }
}

/** What an owner did, for the change log. */
export function ownerLog(db: Db, member: AuthMember, action: Extract<AuditAction, `listing.${string}`>, id: string, details?: Prisma.InputJsonObject): Promise<void> {
  return writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action, entityType: 'listing', entityId: id, ...(details ? { details } : {}) });
}

/** Only the member's own; anybody else's reads as "not there". */
export async function ownListing(db: Db, member: AuthMember, id: string): Promise<ListingRow> {
  const row = await db.listing.findFirst({ where: { id, ownerId: member.userId, deletedAt: null }, include: FULL });
  if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
  return row;
}

/** Answers that were given for another kind of property, or for rent, before it was changed (a plot with 3 BHK): emptied. */
function others(kind: ListingKind): Prisma.ListingUpdateManyMutationInput {
  return Object.fromEntries(listingNotAsked(kind).map((field) => (field === 'survey' ? ['surveyEncrypted', null] : [field, LISTING_LISTS.includes(field) ? [] : null])));
}
/** Which questions this type asks; refused when it is not given on rent. */
function fits(purpose: ListingPurpose, type: { form: string | null }): PropertyForm {
  const form = (type.form ?? 'OTHER') as PropertyForm;
  if (!purposeFits(purpose, form)) throw refuse('LISTING_NOT_ON_RENT', HttpStatus.CONFLICT);
  return form;
}
