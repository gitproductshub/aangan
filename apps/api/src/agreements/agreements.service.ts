import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isFee, isSplit, type ListingPurpose, type ProjectKind, type UnitFields, type UnitState } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { openWords } from '../broker/broker-book.js';
import { decryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { stateOf, upWhere } from '../listings/listing-life.js';
import { listingFile, STILL_THERE } from '../listings/listing-files.js';
import { fileLink } from '../files/file-links.js';
import { mayAdd, mayKeep, refuse } from '../listings/listing-refusal.js';
import { FULL, type ListingFull, listingFull, type ListingRow } from '../listings/listing-view.js';
import { MyListingsService, ownListing, type Sent } from '../listings/my-listings.service.js';
import { today } from '../listings/per-day.service.js';
import { type Listed, withListedBy } from '../listings/open-more.js';
import { openFull, openFullOf, openLine, type OpenLine, openLineOf } from '../listings/open-view.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { lookedProject, type LookedProject, PROJECT_FULL, PROJECT_LINE, projectFull, projectLine, type ProjectLine } from '../projects/project-view.js';
import { unitsOf } from '../projects/unit-view.js';
import type { AanganLine, Lang } from './aangan-line.js';
import { type AgreementRules, AgreementRulesService } from './agreement-rules.service.js';
import { settleAgreements } from './agreement-close.js';
import { type AgreementKind, agreementState, type AgreementTab, answerUntil, LENDS, running, tabWhere, turnOf, validUntil, BROKERS, SHARES } from './agreement-state.js';
import { type AgreementFull, type AgreementLine, agreementLine, agreementRecord, type AgreementRow, countedTerms, type Glimpse, glimpse, numberText, RECORD, type Terms, VERSIONS } from './agreement-view.js';
import { BrokersService, demoAllows } from './brokers.service.js';
import { publicShop } from '../vendor/shop-cards.js';
import { placesLeft } from './network-view.js';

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
/** A property that an agreement opens for this broker now. */
export interface LentLine {
  /** The agreement. */
  id: string;
  number: string;
  kind: AgreementKind;
  /** Who gave it. */
  from: string;
  terms: Terms | null;
  validUntil: string;
  property: OpenLine & Listed;
}
/** A project of a builder, or some units of it, that an agreement opens for this broker now (Phase 6.6). */
export interface LentProject {
  /** The agreement. */
  id: string;
  number: string;
  /** The company. */
  from: string;
  terms: Terms | null;
  validUntil: string;
  /** So many units it is about; null = all. */
  units: number | null;
  project: ProjectLine;
}
/** One unit for the broker who sells it: never whom it is booked for. */
export type LentUnit = UnitFields & { id: string; status: UnitState };
/** What each side may say once after the yes of both (V3-8): only a record, never a payment. */
export const MARKS = ['DEAL_DONE', 'FEE_PAID'] as const;
export type Mark = (typeof MARKS)[number];
const OPEN: string[] = ['PENDING', 'COUNTER', 'ACTIVE'];
/** So many brokers of one property stand on its page. */
const MOST_BROKERS = 50;
/** V5-24 "a daily limit for agreements": nobody asks more brokers in one day. */
export const MOST_A_DAY = 10;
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
    private readonly rules: AgreementRulesService,
    private readonly live: LiveEvents,
  ) {}

  async list(member: AuthMember, tab: AgreementTab, page: ListQuery): Promise<ListPage<AgreementLine>> {
    mayKeep(member);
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
      const covers = await coversOf(db, this.config.hashSecret, found.items);
      return { ...found, items: found.items.map((a) => agreementLine(a, member.userId, covers.get(a.id) ?? null, now)) };
    });
  }

  /** What waits for an answer of this member: the number on the menu. */
  async numbers(member: AuthMember): Promise<{ waiting: number }> {
    mayKeep(member);
    return this.database.run(marketOf(member), async (db) => ({ waiting: await db.agreement.count({ where: tabWhere('waiting', member.userId, new Date()) }) }));
  }

  async one(member: AuthMember, id: string): Promise<AgreementFull> {
    mayKeep(member);
    const now = new Date();
    const { line } = await this.rules.current();
    return this.database.run(marketOf(member), async (db) => {
      const row = await db.agreement.findFirst({ where: { id, OR: [{ fromId: member.userId }, { toId: member.userId }] }, include: RECORD });
      if (!row) throw refuse('AGREEMENT_GONE', HttpStatus.NOT_FOUND);
      const covers = await coversOf(db, this.config.hashSecret, [row]);
      const record = agreementRecord(row, member.userId, covers.get(row.id) ?? null, now, line);
      const [phone] = await db.$queryRaw<{ sealed: string | null }[]>`SELECT agreement_phone(${id}::uuid) AS sealed`;
      const own = row.listingId ? await db.listing.findFirst({ where: { id: row.listingId, ownerId: member.userId, deletedAt: null }, select: { id: true } }) : null;
      const need = row.kind === 'NEED' && record.mine ? await db.customerNeed.findFirst({ where: { agreementId: id, brokerId: member.userId, customer: { deletedAt: null } }, select: { customer: { select: { id: true, nameEncrypted: true } } } }) : null;
      return {
        ...record,
        phone: phone?.sealed ? decryptText(this.config.hashSecret, 'phone', phone.sealed) : null,
        open: record.mine || BROKERS.includes(record.kind) || !(record.state === 'ACTIVE' || (record.kind === 'FOR_OWNER' && record.state === 'PENDING')) ? null : await this.shared(db, row, now),
        lent: !record.mine && SHARES.includes(record.kind) && record.state === 'ACTIVE' ? await this.lentPage(db, member, row, now) : null,
        project: !record.mine && (record.kind === 'PROJECT' || record.kind === 'WORK') && record.state === 'ACTIVE' ? await this.lentProject(db, row) : null,
        listingId: own?.id ?? null,
        projectId: record.mine && row.projectId && (await db.project.count({ where: { id: row.projectId, deletedAt: null } })) > 0 ? row.projectId : null,
        shop: record.mine && row.kind === 'WORK' ? await this.database.run({ kind: 'system', reason: 'the page of a shop' }, (all) => publicShop(all, row.toId)) : null,
        customer: need && { id: need.customer.id, name: openWords(this.config.hashSecret, need.customer.nameEncrypted) ?? '' },
      };
    });
  }

  async withBroker(member: AuthMember, listingId: string): Promise<{ agreement: WithBroker | null }> {
    mayAdd(member);
    const now = new Date();
    return this.database.run(actorOf(member), async (db) => {
      const rows = await db.agreement.findMany({ where: { listingId, fromId: member.userId, kind: 'OWNER_BROKER' }, orderBy: { id: 'desc' }, take: 1 });
      return { agreement: openOnes(rows, now)[0] ?? null };
    });
  }

  /** The same for a broker's own property: many brokers can have it side by side (V4-8). */
  async withBrokers(member: AuthMember, listingId: string): Promise<{ items: (WithBroker & { asks: boolean })[] }> {
    mayAdd(member);
    const now = new Date();
    return this.database.run(actorOf(member), async (db) => {
      const rows = await db.agreement.findMany({ where: { listingId, fromId: member.userId, kind: { in: BROKERS }, status: { in: OPEN } }, orderBy: { id: 'desc' }, take: MOST_BROKERS });
      return { items: openOnes(rows, now).map((a) => ({ ...a, asks: rows.some((r) => r.id === a.id && r.turnId === member.userId && a.state !== 'ACTIVE') })) };
    });
  }

  /** What owners and other brokers gave this broker by agreement, the newest first (P4 Network). */
  async lent(member: AuthMember, page: ListQuery): Promise<ListPage<LentLine>> {
    mayAdd(member);
    const where = { toId: member.userId, listingId: { not: null }, ...running(new Date()) } satisfies Prisma.AgreementWhereInput;
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(
        member.role,
        page,
        'desc',
        ({ where: from, ...rest }) => db.agreement.findMany({ where: { AND: [where, from] }, ...rest, include: VERSIONS }),
        () => db.agreement.count({ where }),
      );
      const rows = await db.listing.findMany({ where: { id: { in: found.items.flatMap((a) => a.listingId ?? []) }, deletedAt: null }, ...openLineOf(member.userId) });
      const lines = await withListedBy(db, rows.map((row) => openLine(this.config.hashSecret, member.userId, row)));
      return {
        ...found,
        items: found.items.flatMap((a) => {
          const property = lines.find((l) => l.id === a.listingId);
          return property ? [{ id: a.id, number: numberText(a.number), kind: a.kind as AgreementKind, from: a.fromName, terms: countedTerms(a), validUntil: a.validUntil?.toISOString() ?? '', property }] : [];
        }),
      };
    });
  }

  /** The same for the projects of builders (P2 Broker ko Project Share; Phase 6.6). */
  async lentProjects(member: AuthMember, page: ListQuery): Promise<ListPage<LentProject>> {
    mayAdd(member);
    const where = { toId: member.userId, ...running(new Date()), kind: 'PROJECT' } satisfies Prisma.AgreementWhereInput;
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(
        member.role,
        page,
        'desc',
        ({ where: from, ...rest }) => db.agreement.findMany({ where: { AND: [where, from] }, ...rest, include: { ...VERSIONS, _count: { select: { units: true } } } }),
        () => db.agreement.count({ where }),
      );
      const ids = found.items.flatMap((a) => a.projectId ?? []);
      const rows = await db.project.findMany({ where: { id: { in: ids } }, include: PROJECT_LINE });
      const units = await unitsOf(db, ids);
      return {
        ...found,
        items: found.items.flatMap((a) => {
          const row = rows.find((p) => p.id === a.projectId);
          return row ? [{ id: a.id, number: numberText(a.number), from: a.fromName, terms: countedTerms(a), validUntil: a.validUntil?.toISOString() ?? '', units: a._count.units || null, project: projectLine(this.config.hashSecret, row, units.get(row.id)) }] : [];
        }),
      };
    });
  }

  /** The units an active agreement is about, as they stand now. The database gives a broker no other one (project_units_shared). */
  async lentUnits(member: AuthMember, id: string, { status, q, ...page }: ListQuery & { status?: UnitState; q?: string }): Promise<ListPage<LentUnit>> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const a = await db.agreement.findFirst({ where: { id, toId: member.userId, ...running(new Date()), kind: 'PROJECT' }, select: { projectId: true } });
      if (!a?.projectId) throw refuse('AGREEMENT_GONE', HttpStatus.NOT_FOUND);
      const where: Prisma.ProjectUnitWhereInput = { projectId: a.projectId, deletedAt: null, ...(status ? { status } : {}), ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) };
      const found = await readListPage(
        member.role,
        page,
        'asc',
        ({ where: from, ...rest }) => db.projectUnit.findMany({ where: { AND: [where, from] }, ...rest, select: { id: true, kind: true, name: true, bhk: true, area: true, price: true, status: true } }),
        () => db.projectUnit.count({ where }),
      );
      return { ...found, items: found.items.map((u) => ({ ...u, kind: u.kind as ProjectKind, status: u.status as UnitState, price: u.price === null ? null : Number(u.price) })) };
    });
  }

  /** An owner asks one broker (V3-5, V4-3), or a broker gives his property to another one (V3-8, V4-2); nothing is shared yet. */
  async send(member: AuthMember, input: { listingId: string; pick: string; terms: Terms; ticks: Ticks }): Promise<{ id: string }> {
    mayAdd(member);
    const kind: AgreementKind = member.role === 'BROKER' ? 'BROKER_BROKER' : 'OWNER_BROKER';
    const rules = await this.rules.forNew(kind);
    const brokerId = await this.brokers.open(member, input.pick);
    const now = new Date();
    const made = await this.database.run(marketOf(member), async (db) => {
      await oneAtATime(db, input.listingId);
      let listing = await ownListing(db, member, input.listingId);
      fits(kind, input.terms, listing.purpose);
      // "Saved" of Aangan, given to one broker: it is up for him alone, not on the website (V4 point 9).
      if (member.house && listing.status === 'DRAFT') listing = await this.listings.publish(db, member, listing, false);
      if (stateOf(listing, now) !== 'LIVE') throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      await settleAgreements(db, { listingId: listing.id }, now);
      if ((await db.agreement.count({ where: { listingId: listing.id, ...(kind === 'BROKER_BROKER' ? { kind: { in: SHARES }, toId: brokerId } : { kind }), status: { in: OPEN } } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      await demoAllows(db, member, brokerId);
      if (!member.house && (await db.agreement.count({ where: { fromId: member.userId, createdAt: { gte: today(now) } } })) >= MOST_A_DAY) throw refuse('AGREEMENT_DAY_FULL', HttpStatus.CONFLICT);
      return makeAgreement(db, member, { kind, listingId: listing.id, about: this.paper(listing, now), toId: brokerId, terms: input.terms, ticks: input.ticks }, rules, now);
    });
    this.live.tell(brokerId, 'agreements');
    return made;
  }

  /** "Add a property for me" (P5 Extra, V4-2): the helper sends what he wrote; the owner says that it is his and right. */
  async sendToOwner(member: AuthMember, listingId: string, ticks: Ticks): Promise<{ id: string }> {
    mayAdd(member);
    const rules = await this.rules.forNew('FOR_OWNER');
    const now = new Date();
    const { id, ownerId } = await this.database.run(marketOf(member), async (db) => {
      await oneAtATime(db, listingId);
      const listing = await ownListing(db, member, listingId);
      if (listing.status !== 'DRAFT') throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
      if (!listingFull(this.config.hashSecret, listing, now).complete) throw refuse('LISTING_NOT_COMPLETE', HttpStatus.CONFLICT);
      const link = await db.helperLink.findFirst({ where: { listingId, helperId: member.userId, closedAt: null }, select: { id: true, ownerId: true } });
      if (!link) throw refuse('HELP_GONE', HttpStatus.CONFLICT);
      await settleAgreements(db, { listingId }, now);
      if ((await db.agreement.count({ where: { listingId, status: 'PENDING' } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      const made = await makeAgreement(db, member, { kind: 'FOR_OWNER', listingId, about: this.paper(listing, now), toId: link.ownerId, terms: null, ticks }, rules, now);
      await db.helperLink.update({ where: { id: link.id }, data: { agreementId: made.id } });
      return { ...made, ownerId: link.ownerId };
    });
    this.live.tell(ownerId, 'agreements');
    return { id };
  }

  /** Yes to exactly the version `no`. From now on it is shared; what was written for the owner is his, and goes to Aangan when a place is free. */
  async accept(member: AuthMember, id: string, no: number, ticks: Ticks): Promise<{ sent: Sent | null; listingId: string | null }> {
    mayAdd(member);
    const { line } = await this.rules.current();
    const { row, listingId } = await this.act(member, id, no, async (db, a, now) => {
      if (turnOf(a, now) !== member.userId) throw changed();
      const seller = LENDS.includes(a.kind);
      // Sold, over or changed meanwhile: there is nothing to share.
      if (seller && a.listingId && a.status !== 'ACTIVE' && !(await db.listing.findFirst({ where: { id: a.listingId, ...upWhere(now) }, select: { id: true } }))) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      if (a.projectId && a.status !== 'ACTIVE' && !(await projectIsUp(db, a.projectId))) throw refuse('PROJECT_GONE', HttpStatus.CONFLICT);
      if (a.offerId && a.listingId) await oneAtATime(db, a.listingId);
      if (a.offerId && (await placesLeft(db, a.offerId)) === 0) throw refuse('NETWORK_FULL', HttpStatus.CONFLICT);
      await db.agreementEvent.create({ data: { agreementId: id, no, byId: member.userId, what: 'ACCEPTED', at: now, ...said(ticks, line, now) } });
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
    mayAdd(member);
    const { line, days } = await this.rules.current();
    await this.act(member, id, no, async (db, a, now) => {
      const turn = turnOf(a, now);
      const active = agreementState(a, now) === 'ACTIVE';
      // What stands there for all brokers is fixed beforehand (V3-9, V4-2).
      if (!LENDS.includes(a.kind) || a.kind === 'NETWORK' || a.projectOfferId || (turn ? turn !== member.userId : !active)) throw changed();
      const newest = a.versions[0];
      if (!newest || a.lastNo >= MOST_VERSIONS) throw refuse('AGREEMENT_TOO_MANY', HttpStatus.CONFLICT);
      fits(a.kind, terms, (newest.property as { purpose?: string }).purpose ?? 'SELL');
      const next = a.lastNo + 1;
      await db.agreementVersion.create({ data: { agreementId: id, no: next, byId: member.userId, ...terms, property: newest.property as Prisma.InputJsonObject } });
      await db.agreementEvent.create({ data: { agreementId: id, no: next, byId: member.userId, what: 'COUNTER', at: now, ...said(ticks, line, now) } });
      await db.agreement.update({ where: { id }, data: { status: active ? 'ACTIVE' : 'COUNTER', lastNo: next, turnId: member.userId === a.fromId ? a.toId : a.fromId, answerBy: answerUntil(now, days) } });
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

  /** "Deal done", and after it "commission received" (V3-8): each side for itself, once, also after the days of the agreement are over. */
  async mark(member: AuthMember, id: string, what: Mark): Promise<void> {
    await this.act(member, id, null, async (db, a, now) => {
      const said = await db.agreementEvent.findMany({ where: { agreementId: id, byId: member.userId, what: { in: [...MARKS] } }, select: { what: true } });
      const has = (mark: Mark) => said.some((e) => e.what === mark);
      if (!BROKERS.includes(a.kind) || a.agreedNo === null || has(what) || (what === 'FEE_PAID' && !has('DEAL_DONE'))) throw changed();
      await db.agreementEvent.create({ data: { agreementId: id, no: a.agreedNo, byId: member.userId, what, at: now } });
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
    mayKeep(member);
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

  private readonly paper = (listing: ListingRow, now: Date): Glimpse => glimpse(listingFull(this.config.hashSecret, listing, now));

  /** The property as the agreement opens it. The database decides it again (policy listings_shared); the papers come only for its owner. */
  private async shared(db: Db, a: AgreementRow, now: Date): Promise<ListingFull | null> {
    if (!a.listingId) return null;
    const row = await db.listing.findFirst({ where: { id: a.listingId, ownerId: a.fromId, deletedAt: null, ...(a.kind === 'OWNER_BROKER' ? { status: { not: 'DRAFT' } } : {}) }, include: FULL });
    return row && { ...listingFull(this.config.hashSecret, row, now), helping: null };
  }

  /** A project as the agreement opens it: the numbers of units and the lowest price are those of the units it is about. */
  private async lentProject(db: Db, a: AgreementRow): Promise<LookedProject | null> {
    const row = a.projectId && (await db.project.findUnique({ where: { id: a.projectId }, include: PROJECT_FULL }));
    return row ? lookedProject(await projectFull(db, this.config.hashSecret, row)) : null;
  }

  /** For another broker: only what everybody may see of a property. The sealed answers do not even leave the database (open-view.ts). */
  private async lentPage(db: Db, member: AuthMember, a: AgreementRow, now: Date): Promise<AgreementFull['lent']> {
    if (!a.listingId) return null;
    const row = await db.listing.findFirst({ where: { id: a.listingId, ownerId: a.fromId, deletedAt: null, status: { not: 'DRAFT' } }, ...openFullOf(member.userId) });
    if (!row) return null;
    const [page] = await withListedBy(db, [openFull(this.config.hashSecret, member.userId, row, now)]);
    return page ?? null;
  }
}

/** The first version of a new one, with both ticks of the one who sends it: now the other one has to answer. */
export async function makeAgreement(db: Db, member: AuthMember, input: { kind: AgreementKind; listingId?: string; projectId?: string; about: Glimpse; toId: string; terms: Terms | null; ticks: Ticks }, rules: AgreementRules, now: Date): Promise<{ id: string }> {
  const { kind, listingId, projectId, about, toId, terms, ticks } = input;
  const { id } = await db.agreement.create({ data: { kind, listingId, projectId, fromId: member.userId, toId, turnId: toId, answerBy: answerUntil(now, rules.days) }, select: { id: true } });
  await db.agreementVersion.create({ data: { agreementId: id, no: 1, byId: member.userId, ...terms, property: { ...about } as unknown as Prisma.InputJsonObject } });
  await db.agreementEvent.create({ data: { agreementId: id, no: 1, byId: member.userId, what: 'SENT', at: now, ...said(ticks, rules.line, now) } });
  return { id };
}

/** Those that wait for an answer or are active now, for the page of the property. */
export function openOnes(rows: Prisma.AgreementGetPayload<object>[], now: Date): WithBroker[] {
  return rows.filter((a) => OPEN.includes(agreementState(a, now))).map((a) => ({ id: a.id, name: a.toName, state: agreementState(a, now) as WithBroker['state'], until: ((a.status === 'ACTIVE' ? a.validUntil : a.answerBy) ?? now).toISOString() }));
}

/** The first photo of what these agreements are about, by agreement, as far as this person may see it: one question for all properties, one for all projects. */
export async function coversOf(db: Db, hashSecret: string, agreements: { id: string; listingId: string | null; projectId: string | null }[]): Promise<Map<string, string | null>> {
  const [listings, projects] = [agreements.flatMap((a) => a.listingId ?? []), agreements.flatMap((a) => a.projectId ?? [])];
  const files = listings.length ? await db.listingFile.findMany({ where: { ...STILL_THERE, listingId: { in: listings }, kind: 'PHOTO' }, orderBy: { position: 'desc' } }) : [];
  const covers = projects.length ? await db.$queryRaw<{ project_id: string; file_id: string }[]>`SELECT * FROM project_covers(${projects}::uuid[])` : [];
  const small = new Map<string, string | null>([...files.map((f) => [f.listingId, listingFile(hashSecret, f).small] as const), ...covers.map((c) => [c.project_id, fileLink(hashSecret, c.file_id, 'small')] as const)]);
  return new Map(agreements.map((a) => [a.id, small.get(a.listingId ?? a.projectId ?? '') ?? null]));
}

/** Its page is up and its builder is here: the database decides it for everybody the same. */
export async function projectIsUp(db: Db, projectId: string): Promise<boolean> {
  const [row] = await db.$queryRaw<{ up: boolean }[]>`SELECT project_is_up(${projectId}::uuid) AS up`;
  return row?.up === true;
}

/** One after the other: two about the same property at the same second never both count. */
export async function oneAtATime(db: Db, listingId: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`agreements:${listingId}`}, 0))`;
}

/** Both ticks with their time, and the words of Aangan that stood there. */
export function said(ticks: Ticks, line: AanganLine, now: Date): { termsAt: Date; moneyAt: Date; line: string } {
  const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
  return { termsAt: ago(ticks.terms), moneyAt: ago(ticks.money), line: line[ticks.lang] };
}
/** Between two brokers it is a part of the commission, of a project a percent of the price of each unit or rupees per unit (V4-2); nobody has them alone. The work of a vendor: what he does, and the price of all of it in rupees. */
export function fits(kind: string, terms: Terms, purpose: string): void {
  if (kind === 'WORK' && (terms.feeKind !== 'AMOUNT' || !terms.words?.trim())) throw refuse('AGREEMENT_CHANGED', HttpStatus.BAD_REQUEST);
  if ((kind !== 'OWNER_BROKER' && terms.exclusive) || (BROKERS.includes(kind) ? !isSplit(terms.feeKind, terms.fee) : !isFee(terms.feeKind, terms.fee, purpose as ListingPurpose))) throw refuse('AGREEMENT_CHANGED', HttpStatus.BAD_REQUEST);
}
