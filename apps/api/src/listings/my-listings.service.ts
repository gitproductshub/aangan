import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type AreaUnit, floorsFit, LISTING_DETAILS, LISTING_MORE, type ListingField, type ListingFields, listingMissing, type ListingPurpose, type ListingStep, type PropertyForm } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type ListingFile, listingFile, STILL_THERE } from './listing-files.js';
import type { ListingBody } from './listing-body.js';
import { mayAdd, refuse } from './listing-refusal.js';

export type ListingStatus = 'DRAFT' | 'WAITING';
export const LISTING_STATUSES: readonly ListingStatus[] = ['DRAFT', 'WAITING'];
/** Names of an entry of Super Admin's lists; the English one is shown where a language is missing. */
interface Names {
  en: string;
  hi: string | null;
  gu: string | null;
}
export interface ListingLine {
  id: string;
  purpose: ListingPurpose;
  status: ListingStatus;
  typeId: string | null;
  type: Names | null;
  form: PropertyForm | null;
  city: Names | null;
  /** From the list, or as the member wrote it. */
  area: Names | null;
  bhk: number | null;
  size: number | null;
  unit: AreaUnit | null;
  price: number | null;
  /** The first photo, small: a link that works for an hour or two. */
  cover: string | null;
  updatedAt: string;
}
export interface ListingFull extends ListingLine, ListingFields {
  step: ListingStep;
  sentAt: string | null;
  files: ListingFile[];
}

/** Drafts one member may have at a time: nobody needs more, and nothing can be flooded. */
const MOST_DRAFTS = 20;
const NAMES = { select: { nameEn: true, nameHi: true, nameGu: true } } as const;
/** The cover, or everything that was added. */
const COVER = { files: { where: { ...STILL_THERE, kind: 'PHOTO' }, orderBy: { position: 'asc' }, take: 1 } } as const satisfies Prisma.ListingInclude;
const FILES = { files: { where: STILL_THERE, orderBy: { position: 'asc' } } } as const satisfies Prisma.ListingInclude;
const ENTRIES = { type: { select: { ...NAMES.select, form: true } }, city: NAMES, area: NAMES } as const satisfies Prisma.ListingInclude;
type Row = Prisma.ListingGetPayload<{ include: typeof ENTRIES & typeof FILES }>;

/** "Apni property daalna" (Common p3, P5 Bechna; Phase 3.2): the member's own properties, from the first tap to "sent". */
@Injectable()
export class MyListingsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(member: AuthMember, input: ListQuery & { status?: ListingStatus }): Promise<ListPage<ListingLine>> {
    const where = { ownerId: member.userId, deletedAt: null, ...(input.status ? { status: input.status } : {}) };
    return this.database.run(actorOf(member), async (db) => {
      const page = await readListPage(
        member.role,
        input,
        'desc',
        ({ where: from, ...rest }) => db.listing.findMany({ where: { AND: [where, from] }, ...rest, include: { ...ENTRIES, ...COVER } }),
        () => db.listing.count({ where }),
      );
      return { ...page, items: page.items.map((row) => this.line(row)) };
    });
  }

  async one(member: AuthMember, id: string): Promise<ListingFull> {
    return this.database.run(actorOf(member), async (db) => this.full(await this.own(db, member, id)));
  }

  /** The first tap: what kind of property. From here on everything is saved by itself. */
  async start(member: AuthMember, input: { purpose: ListingPurpose; typeId: string }): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      await this.roomForDraft(db, member);
      const { form } = await this.entry(db, input.typeId, 'PROPERTY');
      // The member's own city stands there already, when Aangan works in it.
      const { city } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true } });
      const own = city ? await db.listEntry.findFirst({ where: { kind: 'CITY', hiddenAt: null, nameEn: { equals: city, mode: 'insensitive' } }, select: { id: true } }) : null;
      // Homes and shops are measured in sq ft here; land in vigha, sq yard ... : the owner says it.
      return db.listing.create({ data: { ownerId: member.userId, ...input, cityId: own?.id ?? null, unit: form === 'LAND' ? null : 'SQFT', step: 'place' }, select: { id: true } });
    });
  }

  async save(member: AuthMember, id: string, { step, address, pin, ...body }: ListingBody): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const old = await this.own(db, member, id);
      if (old.status !== 'DRAFT') throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      // What was hidden by Super Admin meanwhile stays where it already is, but cannot be chosen again.
      if (body.typeId && body.typeId !== old.typeId) await this.entry(db, body.typeId, 'PROPERTY');
      if (body.cityId && body.cityId !== old.cityId) await this.entry(db, body.cityId, 'CITY');
      const cityId = body.cityId === undefined ? old.cityId : body.cityId;
      if (body.areaId && body.areaId !== old.areaId) await this.entry(db, body.areaId, 'AREA', cityId);
      // Another city: the area belonged to the old one.
      const moved = cityId !== old.cityId && !body.areaId ? { areaId: null } : {};
      const { count } = await db.listing.updateMany({
        where: { id, ownerId: member.userId, status: 'DRAFT', deletedAt: null },
        data: { ...body, ...moved, ...(pin === undefined ? {} : { lat: pin?.lat ?? null, lng: pin?.lng ?? null }), ...(step ? { step } : {}), ...(address === undefined ? {} : { addressEncrypted: address ? this.seal(address) : null }) },
      });
      if (count === 0) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
    });
  }

  /** "Send": complete, with only the answers that belong to this kind of property. Aangan checks it before anybody sees it (V3-3). */
  async send(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const row = await this.own(db, member, id);
      const fields = this.full(row);
      if (listingMissing(fields).length > 0 || !floorsFit(fields)) throw refuse('LISTING_NOT_COMPLETE', HttpStatus.CONFLICT);
      const { count } = await db.listing.updateMany({
        where: { id, ownerId: member.userId, status: 'DRAFT', deletedAt: null },
        data: { ...others(formOf(row)), ...(row.areaId ? { areaText: null } : {}), status: 'WAITING', sentAt: new Date() },
      });
      if (count === 0) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      await this.log(db, member, 'listing.send', id);
    });
  }

  /** "Edit" of one that was sent: it is a draft again, and Aangan checks it after it is sent again. */
  async reopen(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await this.own(db, member, id);
      const { count } = await db.listing.updateMany({ where: { id, ownerId: member.userId, status: 'WAITING', deletedAt: null }, data: { status: 'DRAFT', sentAt: null, step: 'type' } });
      if (count > 0) await this.log(db, member, 'listing.reopen', id);
    });
  }

  /** "Make a copy": a new draft with the same answers, for the next flat in the same building. */
  async copy(member: AuthMember, id: string): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      await this.own(db, member, id);
      const answers = await db.listing.findUniqueOrThrow({ where: { id }, omit: { id: true, status: true, step: true, sentAt: true, createdAt: true, updatedAt: true } });
      await this.roomForDraft(db, member);
      return db.listing.create({ data: { ...answers, step: 'type' }, select: { id: true } });
    });
  }

  /** Taken away by the owner; the row stays in the database. */
  async remove(member: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      await this.own(db, member, id);
      const { count } = await db.listing.updateMany({ where: { id, ownerId: member.userId, deletedAt: null }, data: { deletedAt: new Date() } });
      if (count > 0) await this.log(db, member, 'listing.remove', id);
    });
  }

  /** Only the member's own; anybody else's reads as "not there". */
  private async own(db: Db, member: AuthMember, id: string): Promise<Row> {
    const row = await db.listing.findFirst({ where: { id, ownerId: member.userId, deletedAt: null }, include: { ...ENTRIES, ...FILES } });
    if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  private async entry(db: Db, id: string, kind: 'PROPERTY' | 'CITY' | 'AREA', parentId: string | null = null): Promise<{ form: string | null }> {
    const entry = await db.listEntry.findFirst({ where: { id, kind, parentId, hiddenAt: null }, select: { form: true } });
    if (!entry) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
    return entry;
  }

  private async roomForDraft(db: Db, member: AuthMember): Promise<void> {
    if ((await db.listing.count({ where: { ownerId: member.userId, status: 'DRAFT', deletedAt: null } })) >= MOST_DRAFTS) throw refuse('LISTING_DRAFTS_FULL', HttpStatus.CONFLICT);
  }

  private log(db: Db, member: AuthMember, action: 'listing.send' | 'listing.reopen' | 'listing.remove', id: string): Promise<void> {
    return writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action, entityType: 'listing', entityId: id });
  }

  private seal(address: string): string {
    return encryptText(this.config.hashSecret, 'listing-address', address);
  }

  private line(row: Row): ListingLine {
    return {
      id: row.id,
      purpose: row.purpose as ListingPurpose,
      status: row.status as ListingStatus,
      typeId: row.typeId,
      type: row.type && names(row.type),
      form: row.type && formOf(row),
      city: row.city && names(row.city),
      area: row.area ? names(row.area) : row.areaText ? { en: row.areaText, hi: null, gu: null } : null,
      bhk: row.bhk,
      size: number(row.size),
      unit: row.unit as AreaUnit | null,
      price: number(row.price),
      cover: row.files[0]?.kind === 'PHOTO' ? listingFile(this.config.hashSecret, row.files[0]).small : null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private full(row: Row): ListingFull {
    return {
      ...this.line(row),
      files: row.files.map((file) => listingFile(this.config.hashSecret, file)),
      pin: row.lat && row.lng ? { lat: Number(row.lat), lng: Number(row.lng) } : null,
      step: row.step as ListingStep,
      sentAt: row.sentAt?.toISOString() ?? null,
      cityId: row.cityId,
      areaId: row.areaId,
      areaText: row.areaText,
      address: row.addressEncrypted ? decryptText(this.config.hashSecret, 'listing-address', row.addressEncrypted) : null,
      floor: row.floor,
      floors: row.floors,
      lift: row.lift,
      parking: row.parking,
      maintenance: number(row.maintenance),
      carpet: number(row.carpet),
      builtUp: number(row.builtUp),
      superBuiltUp: number(row.superBuiltUp),
      facing: row.facing as ListingFields['facing'],
      vastu: row.vastu,
      possession: row.possession as ListingFields['possession'],
      ownership: row.ownership as ListingFields['ownership'],
      gated: row.gated,
      amenities: row.amenities as ListingFields['amenities'],
      school: row.school,
      hospital: row.hospital,
      description: row.description,
    };
  }
}

const number = (value: { toString(): string } | null): number | null => (value === null ? null : Number(value));
const names = (e: { nameEn: string; nameHi: string | null; nameGu: string | null }): Names => ({ en: e.nameEn, hi: e.nameHi, gu: e.nameGu });
const formOf = (row: Row): PropertyForm => (row.type?.form ?? 'OTHER') as PropertyForm;

/** Answers that were given for another kind of property before it was changed (a plot with 3 BHK): emptied. */
function others(form: PropertyForm): Prisma.ListingUpdateManyMutationInput {
  const asked = new Set<ListingField>([...LISTING_DETAILS[form], ...LISTING_MORE[form]]);
  const empty = [...new Set([...Object.values(LISTING_DETAILS), ...Object.values(LISTING_MORE)].flat())].filter((field) => !asked.has(field));
  return Object.fromEntries(empty.map((field) => [field, field === 'amenities' ? [] : null]));
}
