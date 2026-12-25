import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isFee, type ListingPurpose } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { pageWhere, stateOf } from '../listings/listing-life.js';
import { listingFile, STILL_THERE } from '../listings/listing-files.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { FULL, type ListingFull, listingFull, type ListingRow } from '../listings/listing-view.js';
import { MyListingsService, ownListing, type Sent } from '../listings/my-listings.service.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { AANGAN_LINE, type Lang } from './aangan-line.js';
import { settleAgreements } from './agreement-close.js';
import { type AgreementKind, agreementState, type AgreementTab, answerUntil, tabWhere, turnOf, validUntil } from './agreement-state.js';
import { type AgreementFull, type AgreementLine, agreementLine, type AgreementRow, glimpse, type Terms, termsOf, VERSIONS } from './agreement-view.js';
import { BrokersService } from './brokers.service.js';

/** The two boxes: how many seconds ago each was ticked, and in which language Aangan's line stood there. */
export interface Ticks {
  terms: number;
  money: number;
  lang: Lang;
}
/** What stands at a property of the member. */
export interface WithBroker {
  id: string;
  name: string;
  state: 'PENDING' | 'COUNTER' | 'ACTIVE';
  until: string;
}
const OPEN: string[] = ['PENDING', 'COUNTER', 'ACTIVE'];
/** V5-24 "a daily limit for agreements": nobody asks more brokers in one day. */
const MOST_A_DAY = 10;
/** So many versions of one agreement; then talking helps more. */
const MOST_VERSIONS = 20;

const changed = () => refuse('AGREEMENT_CHANGED', HttpStatus.CONFLICT);

/** Agreements between two members (V4 1-6; Phase 3.9): nothing is shared before both said yes to the same version, and the record stays. */
@Injectable()
export class AgreementsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly brokers: BrokersService,
    private readonly listings: MyListingsService,
    private readonly live: LiveEvents,
  ) {}

  async list(member: AuthMember, tab: AgreementTab, page: ListQuery): Promise<ListPage<AgreementLine>> {
    mayAdd(member);
    const now = new Date();
    const where = tabWhere(tab, member.userId, now);
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(
        member.role,
        page,
        'desc',
        ({ where: from, ...rest }) => db.agreement.findMany({ where: { AND: [where, from] }, ...rest, include: { versions: { ...VERSIONS.versions, take: 1 } } }),
        () => db.agreement.count({ where }),
      );
      const covers = await this.covers(db, found.items.map((a) => a.listingId));
      return { ...found, items: found.items.map((a) => agreementLine(a, member.userId, covers.get(a.listingId) ?? null, now)) };
    });
  }

  /** What waits for an answer of this member: the number on the menu. */
  async numbers(member: AuthMember): Promise<{ waiting: number }> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => ({ waiting: await db.agreement.count({ where: tabWhere('waiting', member.userId, new Date()) }) }));
  }

  async one(member: AuthMember, id: string): Promise<AgreementFull> {
    mayAdd(member);
    const now = new Date();
    return this.database.run(marketOf(member), async (db) => {
      const row = await db.agreement.findFirst({ where: { id, OR: [{ fromId: member.userId }, { toId: member.userId }] }, include: { ...VERSIONS, events: { orderBy: { id: 'asc' } } } });
      if (!row) throw refuse('AGREEMENT_GONE', HttpStatus.NOT_FOUND);
      const covers = await this.covers(db, [row.listingId]);
      const line = agreementLine(row, member.userId, covers.get(row.listingId) ?? null, now);
      const [phone] = await db.$queryRaw<{ sealed: string | null }[]>`SELECT agreement_phone(${id}::uuid) AS sealed`;
      const own = await db.listing.findFirst({ where: { id: row.listingId, ownerId: member.userId, deletedAt: null }, select: { id: true } });
      return {
        ...line,
        no: row.lastNo,
        agreedNo: row.agreedNo,
        versions: row.versions.map((v) => ({ no: v.no, mine: v.byId === member.userId, at: v.createdAt.toISOString(), terms: termsOf(v) })),
        acts: row.events.map((e) => ({
          what: e.what,
          no: e.no,
          mine: e.byId && e.byId === member.userId,
          at: e.at.toISOString(),
          note: e.note,
          termsAt: e.termsAt?.toISOString() ?? null,
          moneyAt: e.moneyAt?.toISOString() ?? null,
        })) as AgreementFull['acts'],
        me: line.mine ? row.fromName : row.toName,
        acceptedAt: row.acceptedAt?.toISOString() ?? null,
        endedAt: row.endedAt?.toISOString() ?? null,
        line: AANGAN_LINE,
        phone: phone?.sealed ? decryptText(this.config.hashSecret, 'phone', phone.sealed) : null,
        open: line.mine || !(line.state === 'ACTIVE' || (line.kind === 'FOR_OWNER' && line.state === 'PENDING')) ? null : await this.shared(db, row, now),
        listingId: own?.id ?? null,
      };
    });
  }

  async withBroker(member: AuthMember, listingId: string): Promise<{ agreement: WithBroker | null }> {
    mayAdd(member);
    const now = new Date();
    return this.database.run(actorOf(member), async (db) => {
      const rows = await db.agreement.findMany({ where: { listingId, fromId: member.userId, kind: 'OWNER_BROKER' }, orderBy: { id: 'desc' }, take: 1 });
      const [last] = rows.filter((a) => OPEN.includes(agreementState(a, now)));
      return { agreement: last ? { id: last.id, name: last.toName, state: agreementState(last, now) as WithBroker['state'], until: ((last.status === 'ACTIVE' ? last.validUntil : last.answerBy) ?? now).toISOString() } : null };
    });
  }

  /** "Sell with a broker" (V3-5, V4-3): the owner asks one broker; nothing is shared yet. */
  async send(member: AuthMember, input: { listingId: string; pick: string; terms: Terms; ticks: Ticks }): Promise<{ id: string }> {
    mayAdd(member);
    const brokerId = await this.brokers.open(member, input.pick);
    const now = new Date();
    const made = await this.database.run(marketOf(member), async (db) => {
      await this.oneAtATime(db, input.listingId);
      const listing = await ownListing(db, member, input.listingId);
      if (stateOf(listing, now) !== 'LIVE') throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      fits(input.terms, listing.purpose);
      await settleAgreements(db, listing.id, now);
      if ((await db.agreement.count({ where: { listingId: listing.id, kind: 'OWNER_BROKER', status: { in: ['PENDING', 'COUNTER', 'ACTIVE'] } } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      if ((await db.agreement.count({ where: { fromId: member.userId, createdAt: { gte: today(now) } } })) >= MOST_A_DAY) throw refuse('AGREEMENT_DAY_FULL', HttpStatus.CONFLICT);
      return this.make(db, member, { kind: 'OWNER_BROKER', listing, toId: brokerId, terms: input.terms, ticks: input.ticks }, now);
    });
    this.live.tell(brokerId, 'agreements');
    return made;
  }

  /** "Add a property for me" (P5 Extra, V4-2): the helper sends what he wrote; the owner says that it is his and right. */
  async sendToOwner(member: AuthMember, listingId: string, ticks: Ticks): Promise<{ id: string }> {
    mayAdd(member);
    const now = new Date();
    const { id, ownerId } = await this.database.run(marketOf(member), async (db) => {
      await this.oneAtATime(db, listingId);
      const listing = await ownListing(db, member, listingId);
      if (listing.status !== 'DRAFT') throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      if (!listingFull(this.config.hashSecret, listing, now).complete) throw refuse('LISTING_NOT_COMPLETE', HttpStatus.CONFLICT);
      const link = await db.helperLink.findFirst({ where: { listingId, helperId: member.userId, closedAt: null }, select: { id: true, ownerId: true } });
      if (!link) throw refuse('HELP_GONE', HttpStatus.CONFLICT);
      await settleAgreements(db, listingId, now);
      if ((await db.agreement.count({ where: { listingId, status: 'PENDING' } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      const made = await this.make(db, member, { kind: 'FOR_OWNER', listing, toId: link.ownerId, terms: null, ticks }, now);
      await db.helperLink.update({ where: { id: link.id }, data: { agreementId: made.id } });
      return { ...made, ownerId: link.ownerId };
    });
    this.live.tell(ownerId, 'agreements');
    return { id };
  }

  /** Yes to exactly the version `no`. From now on it is shared; what was written for the owner is his, and goes to Aangan when a place is free. */
  async accept(member: AuthMember, id: string, no: number, ticks: Ticks): Promise<{ sent: Sent | null; listingId: string | null }> {
    const { row, listingId } = await this.act(member, id, no, async (db, a, now) => {
      if (turnOf(a, now) !== member.userId) throw changed();
      const seller = a.kind === 'OWNER_BROKER';
      // Sold, over or changed meanwhile: there is nothing to share.
      if (seller && a.status !== 'ACTIVE' && !(await db.listing.findFirst({ where: { id: a.listingId, status: 'LIVE', ...pageWhere(now) }, select: { id: true } }))) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      await db.agreementEvent.create({ data: { agreementId: id, no, byId: member.userId, what: 'ACCEPTED', at: now, ...said(ticks, now) } });
      await db.agreement.update({ where: { id }, data: { status: 'ACTIVE', agreedNo: no, acceptedAt: now, validUntil: seller ? validUntil(now, a.versions[0]?.days ?? 0) : null, turnId: null, answerBy: null } });
      if (seller) return { row: a, listingId: null };
      const [taken] = await db.$queryRaw<{ id: string }[]>`SELECT agreement_take(${id}::uuid) AS id`;
      return { row: a, listingId: taken?.id ?? null };
    });
    if (row.kind === 'FOR_OWNER') this.live.tell(row.fromId, 'listings');
    if (!listingId) return { sent: null, listingId: null };
    // Without a free place (or after today's number) it stays a complete draft of the owner; its page says so.
    const sent = await this.listings.send(member, listingId).then(
      ({ status }) => status,
      () => null,
    );
    this.live.tell(member.userId, 'listings');
    return { sent, listingId };
  }

  /** "Ask for a change" (V4-4): a new version; the other one answers now. Also while it is active: the old terms count until both said yes. */
  async counter(member: AuthMember, id: string, no: number, terms: Terms, ticks: Ticks): Promise<void> {
    await this.act(member, id, no, async (db, a, now) => {
      const turn = turnOf(a, now);
      const active = agreementState(a, now) === 'ACTIVE';
      if (a.kind !== 'OWNER_BROKER' || (turn ? turn !== member.userId : !active)) throw changed();
      const newest = a.versions[0];
      if (!newest || a.lastNo >= MOST_VERSIONS) throw refuse('AGREEMENT_TOO_MANY', HttpStatus.CONFLICT);
      fits(terms, (newest.property as { purpose?: string }).purpose ?? 'SELL');
      const next = a.lastNo + 1;
      await db.agreementVersion.create({ data: { agreementId: id, no: next, byId: member.userId, ...terms, property: newest.property as Prisma.InputJsonObject } });
      await db.agreementEvent.create({ data: { agreementId: id, no: next, byId: member.userId, what: 'COUNTER', at: now, ...said(ticks, now) } });
      await db.agreement.update({ where: { id }, data: { status: active ? 'ACTIVE' : 'COUNTER', lastNo: next, turnId: member.userId === a.fromId ? a.toId : a.fromId, answerBy: answerUntil(now) } });
      return { row: a };
    });
  }

  /** No: it is over. A change of an active one: the terms stay as they were. */
  async reject(member: AuthMember, id: string, no: number, note: string | null): Promise<void> {
    await this.close(member, id, no, 'REJECTED', note, (turn) => turn === member.userId);
  }

  /** "Take back" before the other one answered (V4-3). */
  async withdraw(member: AuthMember, id: string, no: number): Promise<void> {
    await this.close(member, id, no, 'WITHDRAWN', null, (turn) => turn !== null && turn !== member.userId);
  }

  /** One of the two stops an active one, with a reason (V4-5): what it opened is closed at once. */
  async end(member: AuthMember, id: string, reason: string): Promise<void> {
    await this.act(member, id, null, async (db, a, now) => {
      if (agreementState(a, now) !== 'ACTIVE') throw changed();
      await db.agreementEvent.create({ data: { agreementId: id, no: a.agreedNo ?? a.lastNo, byId: member.userId, what: 'ENDED', at: now, note: reason } });
      await db.agreement.update({ where: { id }, data: { status: 'ENDED', endedAt: now, turnId: null, answerBy: null } });
      return { row: a };
    });
  }

  private async close(member: AuthMember, id: string, no: number, what: 'REJECTED' | 'WITHDRAWN', note: string | null, may: (turn: string | null) => boolean): Promise<void> {
    await this.act(member, id, no, async (db, a, now) => {
      if (!may(turnOf(a, now))) throw changed();
      await db.agreementEvent.create({ data: { agreementId: id, no, byId: member.userId, what, at: now, note } });
      await db.agreement.update({ where: { id }, data: { turnId: null, answerBy: null, ...(a.status === 'ACTIVE' ? {} : { status: what, endedAt: now }) } });
      return { row: a };
    });
  }

  /** One change of one agreement of this member: held until it is done, so two taps at the same moment never both count. */
  private async act<T extends { row: AgreementRow }>(member: AuthMember, id: string, no: number | null, change: (db: Db, a: AgreementRow, now: Date) => Promise<T>): Promise<T> {
    mayAdd(member);
    const done = await this.database.run(marketOf(member), async (db) => {
      await db.$queryRaw`SELECT 1 FROM agreements WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await db.agreement.findFirst({ where: { id, OR: [{ fromId: member.userId }, { toId: member.userId }] }, include: VERSIONS });
      if (!row) throw refuse('AGREEMENT_GONE', HttpStatus.NOT_FOUND);
      if (no !== null && no !== row.lastNo) throw changed();
      return change(db, row, new Date());
    });
    this.live.tell(done.row.fromId === member.userId ? done.row.toId : done.row.fromId, 'agreements');
    return done;
  }

  private async make(db: Db, member: AuthMember, input: { kind: AgreementKind; listing: ListingRow; toId: string; terms: Terms | null; ticks: Ticks }, now: Date): Promise<{ id: string }> {
    const { kind, listing, toId, terms, ticks } = input;
    const { id } = await db.agreement.create({ data: { kind, listingId: listing.id, fromId: member.userId, toId, turnId: toId, answerBy: answerUntil(now) }, select: { id: true } });
    const property = glimpse(listingFull(this.config.hashSecret, listing, now));
    await db.agreementVersion.create({ data: { agreementId: id, no: 1, byId: member.userId, ...terms, property: { ...property } as unknown as Prisma.InputJsonObject } });
    await db.agreementEvent.create({ data: { agreementId: id, no: 1, byId: member.userId, what: 'SENT', at: now, ...said(ticks, now) } });
    return { id };
  }

  private async oneAtATime(db: Db, listingId: string): Promise<void> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`agreements:${listingId}`}, 0))`;
  }

  /** The property as the agreement opens it. The database decides it again (policy listings_shared); the papers come only for its owner. */
  private async shared(db: Db, a: AgreementRow, now: Date): Promise<ListingFull | null> {
    const row = await db.listing.findFirst({ where: { id: a.listingId, ownerId: a.fromId, deletedAt: null, ...(a.kind === 'OWNER_BROKER' ? { status: { not: 'DRAFT' } } : {}) }, include: FULL });
    return row && { ...listingFull(this.config.hashSecret, row, now), helping: null };
  }

  /** The first photo of these properties, as far as this member may see it: one question for all. */
  private async covers(db: Db, ids: string[]): Promise<Map<string, string | null>> {
    if (ids.length === 0) return new Map();
    const files = await db.listingFile.findMany({ where: { ...STILL_THERE, listingId: { in: ids }, kind: 'PHOTO' }, orderBy: { position: 'desc' } });
    return new Map(files.map((f) => [f.listingId, listingFile(this.config.hashSecret, f).small]));
  }
}

/** Both ticks with their time, and the words of Aangan that stood there. */
function said(ticks: Ticks, now: Date): { termsAt: Date; moneyAt: Date; line: string } {
  const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
  return { termsAt: ago(ticks.terms), moneyAt: ago(ticks.money), line: AANGAN_LINE[ticks.lang] };
}
function fits(terms: Terms, purpose: string): void {
  if (!isFee(terms.feeKind, terms.fee, purpose as ListingPurpose)) throw refuse('AGREEMENT_CHANGED', HttpStatus.BAD_REQUEST);
}
