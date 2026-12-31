import { BadRequestException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { firstUnit, LISTING_LISTS, type ListingKind, listingNotAsked, type ListingPurpose, pincodeIn, type PropertyForm, purposeFits, tradesIn } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { closeAgreements, ownerReads } from '../agreements/agreement-close.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { AccountRole, Prisma } from '../generated/prisma/client.js';
import { placeOpen, takePlace } from './free-listings.service.js';
import { UNDO_MS } from './gone-files.service.js';
import type { ListingBody } from './listing-body.js';
import { goesLive, type ListingState, markLow, stateWhere, UNDECIDED } from './listing-life.js';
import { mayAdd, refuse } from './listing-refusal.js';
import { aanganLog, TITLE } from './listing-log.js';
import { LiveEvents } from '../live/live-events.js';
import { refuseWord, WordsService } from '../words/words.service.js';
import { PerDayService, today } from './per-day.service.js';
import { isComplete, MY_FULL, MY_LINE, type ListingFull, listingFull, type ListingLine, listingLine, type ListingRow } from './listing-view.js';
import { type PriceStep, pricesOf } from './open-more.js';
import { MyPlanService } from '../plans/my-plan.service.js';
import { copySource, saveSource, startSource } from './listing-source.js';

/** Where a property went: to Aangan, or straight to everybody. */
export type Sent = 'WAITING' | 'LIVE';
/** Drafts one member may have at a time: nobody needs more, and nothing can be flooded. */
export const MOST_DRAFTS = 20;

/** "Apni property daalna" (Common p3, P5 Bechna; Phase 3.2): the member's own properties, from the first tap to "sent". */
@Injectable()
export class MyListingsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly plan: MyPlanService,
    private readonly perDay: PerDayService,
    private readonly events: LiveEvents,
    private readonly words: WordsService,
  ) {}

  async list(member: AuthMember, input: ListQuery & { status?: ListingState }): Promise<ListPage<ListingLine>> {
    const now = new Date();
    const where = { ownerId: member.userId, deletedAt: null, ...(input.status ? stateWhere(input.status, now) : {}) };
    return this.database.run(actorOf(member), async (db) => {
      const page = await readListPage(
        member.role,
        input,
        'desc',
        ({ where: from, ...rest }) => db.listing.findMany({ where: { AND: [where, from] }, ...rest, include: MY_LINE }),
        () => db.listing.count({ where }),
      );
      return { ...page, items: page.items.map((row) => listingLine(this.config.hashSecret, row, now)) };
    });
  }

  async one(member: AuthMember, id: string): Promise<ListingFull & { prices: PriceStep[] }> {
    return this.database.run(actorOf(member), async (db) => {
      const full = listingFull(this.config.hashSecret, await ownListing(db, member, id), new Date());
      return { ...full, prices: await pricesOf(db, id, full.purpose) };
    });
  }

  /** The first tap: what kind of property. From here on everything is saved by itself. `forOwner`: written for a member who asked for it (Phase 3.9). */
  async start(member: AuthMember, input: { purpose: ListingPurpose; typeId: string }, forOwner = false, offWebsite = false): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      await this.roomForDraft(db, member);
      const form = fits(member.role, input.purpose, await this.entry(db, input.typeId, 'PROPERTY'));
      // The member's own city stands there already, when Aangan works in it.
      const { city } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true } });
      const own = city ? await db.listEntry.findFirst({ where: { kind: 'CITY', hiddenAt: null, nameEn: { equals: city, mode: 'insensitive' } }, select: { id: true } }) : null;
      const asked = member.role === 'BROKER' && !forOwner && !member.helper && !member.house;
      const made = await db.listing.create({ data: { ownerId: member.userId, ...input, cityId: own?.id ?? null, unit: firstUnit(form), offWebsite, byStaff: !!member.helper, step: asked ? 'owner' : 'place' }, select: { id: true } });
      if (asked) await startSource(db, member, made.id);
      if (member.helper) await ownerLog(db, member, 'listing.help_add', made.id);
      return made;
    });
  }

  async save(member: AuthMember, id: string, { step, whose, ownerName, ownerPhone, ...body }: ListingBody): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const old = await ownListing(db, member, id);
      if (old.status !== 'DRAFT' || (await ownerReads(db, id))) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      const { data } = await this.answers(db, member.role, old, body);
      const { count } = await db.listing.updateMany({ where: { id, ownerId: member.userId, status: 'DRAFT', deletedAt: null }, data: { ...data, ...(step ? { step } : {}) } });
      if (count === 0) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      if (old.source) await saveSource(db, this.config.hashSecret, id, { whose, ownerName, ownerPhone });
    });
  }

  /** New answers as columns, with the entries of the lists looked up; `form` = the kind of property it is with them. */
  async answers(db: Db, role: string, old: ListingRow, { pincode, address, survey, pin, ...body }: Omit<ListingBody, 'step' | 'whose' | 'ownerName' | 'ownerPhone'>): Promise<{ data: Prisma.ListingUncheckedUpdateManyInput; form: string | null }> {
    // What was hidden by Super Admin meanwhile stays where it already is, but cannot be chosen again.
    const type = body.typeId && body.typeId !== old.typeId ? await this.entry(db, body.typeId, 'PROPERTY') : old.type;
    const purpose = body.purpose ?? (old.purpose as ListingPurpose);
    if (type) fits(role, purpose, type);
    // The price of a sale is not the rent of a month.
    const turned = purpose === old.purpose ? {} : { price: body.price ?? null, deposit: body.deposit ?? null };
    if (body.cityId && body.cityId !== old.cityId) await this.entry(db, body.cityId, 'CITY');
    const cityId = body.cityId === undefined ? old.cityId : body.cityId;
    if (body.areaId && body.areaId !== old.areaId) await this.entry(db, body.areaId, 'AREA', cityId);
    // Another city: the area belonged to the old one.
    const moved = cityId !== old.cityId && !body.areaId ? { areaId: null } : {};
    return {
      data: { ...body, ...turned, ...moved, ...(pin === undefined ? {} : { lat: pin?.lat ?? null, lng: pin?.lng ?? null }), ...this.sealed(old, address, survey), ...codeOf(old, pincode, address) },
      form: type?.form ?? null,
    };
  }

  /**
   * "Send": complete, with only the answers that belong to this kind of property, and one of the free places is open. Aangan
   * checks it before anybody sees it (V3-3); only a rented-out one that is as it was approved goes Live at once.
   */
  async send(member: AuthMember, id: string): Promise<{ status: Sent }> {
    mayAdd(member);
    const [{ properties: most = null }, aDay, words] = await Promise.all([this.plan.limits(member), this.perDay.most('listings'), this.words.current()]);
    return this.database.run(actorOf(member), async (db) => {
      const row = await ownListing(db, member, id);
      // Written before a word came into the list, or in the diary.
      refuseWord(words, [row.areaText, row.school, row.hospital, row.description]);
      if (!isComplete(row)) throw refuse('LISTING_NOT_COMPLETE', HttpStatus.CONFLICT);
      if (row.status !== 'DRAFT') throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      // Written for somebody else (Phase 3.9): it goes to him, he sends it.
      if (row.helper) throw refuse('LISTING_FOR_OWNER', HttpStatus.CONFLICT);
      await takePlace(db, member, most);
      // Also the ones he deleted since: sending and deleting all day is what the number is for (V5-24).
      if (!member.house && (await db.listing.count({ where: { ownerId: member.userId, sentAt: { gte: today(new Date()) } } })) >= aDay) throw refuse('LISTING_DAY_FULL', HttpStatus.CONFLICT);
      return { status: await this.goUp(db, member, row) };
    });
  }

  /**
   * A rented-out property free again, with its rent and deposit of now (owner, 25/12/2026): Live at once for 60 days. Without a free place it
   * waits as a draft, and is Live as soon as it is sent.
   */
  async again(member: AuthMember, id: string, money: { price: number; deposit: number }): Promise<{ status: Sent | 'DRAFT' }> {
    mayAdd(member);
    const { properties: most = null } = await this.plan.limits(member);
    return this.database.run(actorOf(member), async (db) => {
      const row = await ownListing(db, member, id);
      if (row.status !== 'SOLD' || row.purpose !== 'RENT') throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      // A question that is new since then: the form asks it.
      if (!isComplete(row)) throw refuse('LISTING_NOT_COMPLETE', HttpStatus.CONFLICT);
      if ((await this.toDraft(db, member, row, { ...money, step: 'words' })) === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      return { status: (await placeOpen(db, member, most)) ? await this.goUp(db, member, row) : 'DRAFT' };
    });
  }

  /** "Edit" of one that was sent, is Live, was refused or sold: a draft again, and Aangan checks it after it is sent again. */
  async reopen(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await this.toDraft(db, member, await ownListing(db, member, id), { step: 'type' });
    });
  }

  /** "Make a copy": a new draft with the same answers, for the next flat in the same building. */
  async copy(member: AuthMember, id: string): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      await ownListing(db, member, id);
      const answers = await db.listing.findUniqueOrThrow({ where: { id }, omit: { id: true, status: true, step: true, sentAt: true, rejectReason: true, createdAt: true, updatedAt: true } });
      await this.roomForDraft(db, member);
      const made = await db.listing.create({ data: { ...answers, ...UNDECIDED, leftTimes: 0, low: false, step: 'type' }, select: { id: true } });
      await copySource(db, member, id, made.id);
      return made;
    });
  }

  /**
   * Taken away by the owner; the row stays in the database. The files of a draft leave the storage a little later (GoneFilesService). A broker who
   * had it loses it at once: what was ended for somebody else has no "Undo".
   */
  async remove(member: AuthMember, id: string): Promise<{ undo: boolean }> {
    const { undo, others } = await this.database.run(actorOf(member), async (db) => {
      const { status } = await ownListing(db, member, id);
      if (await ownerReads(db, id)) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      const { count } = await db.listing.updateMany({ where: { id, ownerId: member.userId, status, deletedAt: null }, data: { deletedAt: new Date() } });
      if (count === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      await ownerLog(db, member, 'listing.remove', id);
      // Written for somebody: his link can be used once more.
      const links = await db.helperLink.updateMany({ where: { listingId: id }, data: { listingId: null, agreementId: null } });
      const others = await closeAgreements(db, [id], 'PROPERTY_REMOVED');
      const undo = links.count === 0 && others.length === 0;
      if (undo) await db.listing.updateMany({ where: { id, ownerId: member.userId }, data: { undoUntil: new Date(Date.now() + UNDO_MS) } });
      return { others, undo };
    });
    for (const who of others) this.events.tell(who, 'agreements');
    return { undo };
  }

  /** "Undo" of `remove`: as it was, when its place is still free. */
  async restore(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const { properties: most = null } = await this.plan.limits(member);
    await this.database.run(actorOf(member), async (db) => {
      const now = new Date();
      const where = { id, ownerId: member.userId, deletedAt: { not: null }, undoUntil: { gt: now } };
      const row = await db.listing.findFirst({ where, select: { status: true, liveUntil: true } });
      if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      if (row.status === 'DRAFT') await this.roomForDraft(db, member);
      else if (row.status === 'WAITING' || (row.status === 'LIVE' && row.liveUntil && row.liveUntil > now)) await takePlace(db, member, most);
      const { count } = await db.listing.updateMany({ where, data: { deletedAt: null, undoUntil: null } });
      if (count > 0) await ownerLog(db, member, 'listing.restore', id);
    });
  }

  /** Only what was rented out keeps what was approved: a sold one may have another owner now, everything else was changed on purpose. */
  private async toDraft(db: Db, member: AuthMember, row: ListingRow, data: Prisma.ListingUpdateManyMutationInput, what: 'listing.reopen' | 'listing.unpublish' = 'listing.reopen'): Promise<number> {
    const { approvedLook, ...undecided } = UNDECIDED;
    const rented = row.status === 'SOLD' && row.purpose === 'RENT';
    const { count } = await db.listing.updateMany({
      where: { id: row.id, ownerId: member.userId, status: { equals: row.status, not: 'DRAFT' }, deletedAt: null },
      data: { status: 'DRAFT', sentAt: null, ...undecided, ...(rented ? {} : { approvedLook }), ...data },
    });
    if (count > 0) await ownerLog(db, member, what, row.id);
    return count;
  }

  /** Aangan's own from "Saved" (V4 point 9): on the website, or only for brokers. */
  async publish(db: Db, member: AuthMember, row: ListingRow, website: boolean): Promise<ListingRow> {
    if (!isComplete(row)) throw refuse('LISTING_NOT_COMPLETE', HttpStatus.CONFLICT);
    if (row.offWebsite === website) await db.listing.updateMany({ where: { id: row.id, ownerId: member.userId, status: 'DRAFT' }, data: { offWebsite: !website } });
    await this.goUp(db, member, row);
    return ownListing(db, member, row.id);
  }

  /** "Unpublish" (V4 point 9): back to "Saved", as it is. */
  async unpublish(db: Db, member: AuthMember, row: ListingRow): Promise<void> {
    if (row.status !== 'LIVE' || (await this.toDraft(db, member, row, { step: 'words' }, 'listing.unpublish')) === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
  }

  /** Aangan's own is up at once: there is nobody else who checks it. */
  private async goUp(db: Db, member: AuthMember, row: ListingRow): Promise<Sent> {
    const now = new Date();
    const where = { id: row.id, ownerId: member.userId, status: 'DRAFT', deletedAt: null };
    await db.listing.updateMany({ where, data: { ...notAsked({ form: (row.type?.form ?? 'OTHER') as PropertyForm, purpose: row.purpose as ListingPurpose }), ...(row.areaId ? { areaText: null } : {}) } });
    const [same] = await db.$queryRaw<{ yes: boolean | null }[]>`SELECT l.purpose = 'RENT' AND listing_look(l) = l.approved_look AS yes FROM listings l WHERE l.id = ${row.id}::uuid`;
    const live = !!member.house || same?.yes === true;
    const { count } = await db.listing.updateMany({ where, data: { sentAt: now, ...(live ? goesLive(now) : { status: 'WAITING', approvedLook: null, rejectReason: null }) } });
    if (count === 0) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
    if (live) await markLow(db, [member.userId], now);
    await ownerLog(db, member, member.house ? 'listing.publish' : live ? 'listing.again' : 'listing.send', row.id);
    return live ? 'LIVE' : 'WAITING';
  }

  private async entry(db: Db, id: string, kind: 'PROPERTY' | 'CITY' | 'AREA', parentId: string | null = null): Promise<{ form: string | null }> {
    const entry = await db.listEntry.findFirst({ where: { id, kind, parentId, hiddenAt: null }, select: { form: true } });
    if (!entry) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
    return entry;
  }

  private async roomForDraft(db: Db, member: AuthMember): Promise<void> {
    // "Saved" of Aangan holds as many as it likes (V4 point 9).
    if (member.house) return;
    if ((await db.listing.count({ where: { ownerId: member.userId, status: 'DRAFT', deletedAt: null } })) >= MOST_DRAFTS) throw refuse('LISTING_DRAFTS_FULL', HttpStatus.CONFLICT);
  }

  /** Only the owner and Aangan read these two. The same words again stay as they are written: nothing was changed. */
  private sealed(old: ListingRow, address?: string | null, survey?: string | null): { addressEncrypted?: string | null; surveyEncrypted?: string | null } {
    const seal = (what: 'address' | 'survey', text: string | null, was: string | null) => {
      const key = `listing-${what}`;
      if (!text || (was && decryptText(this.config.hashSecret, key, was) === text)) return text ? was : null;
      return encryptText(this.config.hashSecret, key, text);
    };
    return { ...(address === undefined ? {} : { addressEncrypted: seal('address', address, old.addressEncrypted) }), ...(survey === undefined ? {} : { surveyEncrypted: seal('survey', survey, old.surveyEncrypted) }) };
  }
}

/** The pincode has a question of its own (Phase 5.2); one that stands in a new address counts too. '' = there is none. */
function codeOf(old: ListingRow, pincode: string | null | undefined, address: string | null | undefined): { pincode?: string } {
  if (pincode !== undefined) return { pincode: pincode ?? '' };
  return address === undefined ? {} : { pincode: pincodeIn(address ?? '') || old.pincode || '' };
}

/** The same step, done by Aangan for the owner: it stands in "Who changed what". */
const HELPED: Partial<Record<AuditAction, AuditAction>> = { 'listing.send': 'listing.help_send', 'listing.remove': 'listing.help_remove', 'listing.sold': 'listing.help_sold', 'listing.renew': 'listing.help_renew' };

/** What an owner did, for the change log; or what Aangan did for him, with the reason. */
export async function ownerLog(db: Db, member: AuthMember, action: Extract<AuditAction, `listing.${string}`>, id: string, details?: Prisma.InputJsonObject): Promise<void> {
  if (member.helper) {
    const { by, reason } = member.helper;
    return aanganLog(db, by, HELPED[action] ?? action, member.userId, { id, ...(await db.listing.findUniqueOrThrow({ where: { id }, select: TITLE })) }, reason);
  }
  return writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action, entityType: 'listing', entityId: id, ...(details ? { details } : {}) });
}

/** Only the member's own; anybody else's reads as "not there". */
export async function ownListing(db: Db, member: AuthMember, id: string): Promise<ListingRow> {
  // A draft of the member's own is no business of Aangan.
  const row = await db.listing.findFirst({ where: { id, ownerId: member.userId, deletedAt: null, ...(member.helper ? { OR: [{ byStaff: true }, { status: { not: 'DRAFT' } }] } : {}) }, include: MY_FULL });
  if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
  return row;
}

/** Answers that were given for another kind of property, or for rent, before it was changed (a plot with 3 BHK): emptied. */
export function notAsked(kind: ListingKind): Prisma.ListingUpdateManyMutationInput {
  return Object.fromEntries(listingNotAsked(kind).map((field) => (field === 'survey' ? ['surveyEncrypted', null] : [field, LISTING_LISTS.includes(field) ? [] : null])));
}
/** Which questions this type asks; refused when it is not given on rent. */
function fits(role: string, purpose: ListingPurpose, type: { form: string | null }): PropertyForm {
  const form = (type.form ?? 'OTHER') as PropertyForm;
  if (!purposeFits(purpose, form)) throw refuse('LISTING_NOT_ON_RENT', HttpStatus.CONFLICT);
  // A developer puts up only land for sale (Phase 7.8); his homes and shops are units of his projects.
  if (!tradesIn(role as AccountRole, purpose, form)) throw new BadRequestException();
  return form;
}
