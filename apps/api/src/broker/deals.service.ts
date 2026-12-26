import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { DEAL_KINDS, DEAL_STAGES, type DealFeeKind, type DealKind, type DealStage, feeOf, isDealFee, OPEN_STAGES } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { askedKeys, searchKeys } from '../common/search-keys.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { undoSince } from '../listings/gone-files.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import type { OpenLine } from '../listings/open-view.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { openWords, sealWords } from './broker-book.js';
import { mayShow, shownPlaces } from './shown-places.js';

/** The commission as the broker says it: 1 %, one month's rent, or a plain amount. */
export interface DealFee {
  feeKind: DealFeeKind;
  fee: number;
}
export interface DealInput {
  kind: DealKind;
  /** Who it is for. */
  name: string;
  customerId: string | null;
  /** One of the two, or nothing yet. */
  listingId: string | null;
  place: string | null;
  /** The price; on rent: a month. */
  amount: number | null;
  feeKind: DealFeeKind | null;
  fee: number | null;
  note: string | null;
}
export interface DealLine {
  id: string;
  kind: DealKind;
  name: string;
  property: OpenLine | null;
  place: string | null;
  amount: number | null;
  /** Rupees; null = price or commission not known yet. */
  feeTotal: number | null;
  received: number;
  stage: DealStage;
  /** Since when it stands there. */
  stageAt: string;
}
export interface DealFull extends DealLine {
  customerId: string | null;
  feeKind: DealFeeKind | null;
  fee: number | null;
  note: string | null;
  at: string;
  payments: { id: string; amount: number; day: string }[];
}
/** Every stage with how many and for how much, and what of his commission has come and is still to come. */
export interface DealSummary {
  stages: Record<DealStage, { n: number; amount: number }>;
  /** The commission of the deals that still run. */
  running: number;
  due: { n: number; amount: number };
  month: number;
  year: number;
  /** The first day of this financial year, "2026-04-01". */
  yearFrom: string;
}
export interface DealFilter {
  /** OPEN = all that still run (also when nothing is asked); DUE = done, but the commission did not come completely. */
  show?: DealStage | 'OPEN' | 'DUE' | 'ALL';
  q?: string;
  customer?: string;
}

const MOST_OF_ONE = 200;
const DAY_MS = 86_400_000;
type Row = Prisma.BrokerDealGetPayload<object>;
const rupees = (value: bigint | null | undefined): number => Number(value ?? 0);
const orNull = (value: bigint | null): number | null => (value === null ? null : Number(value));
const dayOf = (at: Date): string => at.toISOString().slice(0, 10);

/**
 * Deals of a broker and his commission (P4 "Deal pipeline", "Commission tracker", V4-7; Phase 5.4): only a record of his own. No money goes through
 * Aangan, and the database gives the rows to nobody but him (row-level security), as with his customers.
 */
@Injectable()
export class DealsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(member: AuthMember, { show = 'OPEN', q, customer }: DealFilter, page: ListQuery): Promise<ListPage<DealLine>> {
    mayAdd(member);
    const keys = q ? askedKeys(this.config.hashSecret, q) : [];
    return this.database.run(marketOf(member), async (db) => {
      const where: Prisma.BrokerDealWhereInput = {
        ...this.here(member),
        ...(show === 'OPEN' ? { stage: { in: [...OPEN_STAGES] } } : show === 'DUE' ? dueWhere(db) : show === 'ALL' ? {} : { stage: show }),
        ...(customer ? { customerId: customer } : {}),
        ...(q ? (keys.length > 0 ? { searchKeys: { hasEvery: keys } } : { id: { in: [] } }) : {}),
      };
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.brokerDeal.findMany({ where: { AND: [where, from] }, ...rest }), () => db.brokerDeal.count({ where }));
      const places = await shownPlaces(db, this.config.hashSecret, member, found.items);
      return { ...found, items: found.items.map((row) => this.line(row, places)) };
    });
  }

  async summary(member: AuthMember): Promise<DealSummary> {
    mayAdd(member);
    const here = this.here(member);
    const now = today(new Date());
    // The day in India, and from it the month and the financial year (April to March).
    const day = dayOf(new Date(now.getTime() + DAY_MS / 2));
    const [year, month] = [Number(day.slice(0, 4)), Number(day.slice(5, 7))];
    const yearFrom = `${month < 4 ? year - 1 : year}-04-01`;
    return this.database.run(marketOf(member), async (db) => {
      const groups = await db.brokerDeal.groupBy({ by: ['stage'], where: here, _count: { _all: true }, _sum: { amount: true, feeTotal: true } });
      const due = await db.brokerDeal.aggregate({ where: { ...here, ...dueWhere(db) }, _count: { _all: true }, _sum: { feeTotal: true, received: true } });
      const came = async (from: string) => rupees((await db.brokerDealPayment.aggregate({ where: { brokerId: member.userId, paidOn: { gte: new Date(from) }, deal: { deletedAt: null } }, _sum: { amount: true } }))._sum.amount);
      const of = (stage: DealStage) => groups.find((g) => g.stage === stage);
      return {
        stages: Object.fromEntries(DEAL_STAGES.map((s) => [s, { n: of(s)?._count._all ?? 0, amount: rupees(of(s)?._sum.amount) }])) as DealSummary['stages'],
        running: OPEN_STAGES.reduce((sum, s) => sum + rupees(of(s)?._sum.feeTotal), 0),
        due: { n: due._count._all, amount: rupees(due._sum.feeTotal) - rupees(due._sum.received) },
        month: await came(`${day.slice(0, 7)}-01`),
        year: await came(yearFrom),
        yearFrom,
      };
    });
  }

  /** How he said his commission the last time, for each kind of deal: the form begins with it ("apna %"). */
  async usual(member: AuthMember): Promise<Record<DealKind, DealFee | null>> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const rows = await db.brokerDeal.findMany({ where: { ...this.here(member), feeKind: { not: null } }, orderBy: { id: 'desc' }, distinct: ['kind'], select: { kind: true, feeKind: true, fee: true } });
      const last = (kind: DealKind) => rows.find((r) => r.kind === kind);
      return Object.fromEntries(DEAL_KINDS.map((k) => [k, last(k) ? { feeKind: last(k)?.feeKind, fee: Number(last(k)?.fee) } : null])) as Record<DealKind, DealFee | null>;
    });
  }

  async one(member: AuthMember, id: string): Promise<DealFull> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const row = await db.brokerDeal.findFirst({ where: { id, ...this.here(member) }, include: { payments: { orderBy: [{ paidOn: 'desc' }, { id: 'desc' }], take: MOST_OF_ONE }, customer: { select: { deletedAt: true } } } });
      if (!row) throw refuse('DEAL_GONE', HttpStatus.NOT_FOUND);
      return {
        ...this.line(row, await shownPlaces(db, this.config.hashSecret, member, [row])),
        customerId: row.customer?.deletedAt === null ? row.customerId : null,
        feeKind: row.feeKind as DealFeeKind | null,
        fee: row.fee === null ? null : Number(row.fee),
        note: this.open(row.noteEncrypted),
        at: row.createdAt.toISOString(),
        payments: row.payments.map((p) => ({ id: p.id, amount: rupees(p.amount), day: dayOf(p.paidOn) })),
      };
    });
  }

  async add(member: AuthMember, input: DealInput): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      await this.check(db, member, input, null);
      return db.brokerDeal.create({ data: { brokerId: member.userId, ...this.sealed(input) }, select: { id: true } });
    });
  }

  async change(member: AuthMember, id: string, input: DealInput): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      const now = await db.brokerDeal.findFirst({ where: { id, ...this.here(member) }, select: { stage: true, listingId: true, customerId: true } });
      if (!now) throw refuse('DEAL_GONE', HttpStatus.NOT_FOUND);
      const data = this.sealed(input);
      // A deal that is done keeps its price and commission: they can be corrected, not taken out.
      if (now.stage === 'DONE' && data.feeTotal === null) throw refuse('DEAL_FEE_WRONG', HttpStatus.BAD_REQUEST);
      await this.check(db, member, input, now);
      await this.changed(db, member, id, data);
    });
  }

  /** On to the next stage, or back after a wrong tap. Done: with the price and the commission as they came out. */
  async setStage(member: AuthMember, id: string, stage: DealStage, out: (DealFee & { amount: number }) | null): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      const now = await db.brokerDeal.findFirst({ where: { id, ...this.here(member) }, select: { kind: true } });
      if (!now) throw refuse('DEAL_GONE', HttpStatus.NOT_FOUND);
      if (out && !isDealFee(out.feeKind, out.fee, now.kind as DealKind)) throw refuse('DEAL_FEE_WRONG', HttpStatus.BAD_REQUEST);
      await this.changed(db, member, id, { stage, stageAt: new Date(), ...(out ? { ...out, feeTotal: feeOf(out.feeKind, out.fee, out.amount) } : {}) });
    });
  }

  /** Commission came: only written down here. */
  async pay(member: AuthMember, id: string, amount: number, day: string): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      await this.hold(db, member, id);
      await db.brokerDealPayment.create({ data: { brokerId: member.userId, dealId: id, amount, paidOn: new Date(day) } });
      await this.sumUp(db, member, id);
    });
  }

  async unpay(member: AuthMember, id: string, paymentId: string): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      await this.hold(db, member, id);
      const { count } = await db.brokerDealPayment.deleteMany({ where: { id: paymentId, dealId: id, brokerId: member.userId } });
      if (count === 0) throw refuse('DEAL_GONE', HttpStatus.NOT_FOUND);
      await this.sumUp(db, member, id);
    });
  }

  /** Gone from his list at once; "Undo" brings it back. What is older than "Undo" leaves the database with the next one. */
  async remove(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      await db.brokerDeal.deleteMany({ where: { brokerId: member.userId, deletedAt: { lt: undoSince() } } });
      await this.changed(db, member, id, { deletedAt: new Date() });
    });
  }

  async restore(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(marketOf(member), (db) => db.brokerDeal.updateMany({ where: { id, brokerId: member.userId, deletedAt: { gte: undoSince() } }, data: { deletedAt: null } }));
    if (count === 0) throw refuse('DEAL_GONE', HttpStatus.NOT_FOUND);
  }

  private readonly here = (member: AuthMember) => ({ brokerId: member.userId, deletedAt: null });
  private readonly open = (sealed: string | null): string | null => openWords(this.config.hashSecret, sealed);

  /** Only his own customer, and only a property that he may show; what stood there before may stay. */
  private async check(db: Db, member: AuthMember, { customerId, listingId }: DealInput, now: { listingId: string | null; customerId: string | null } | null): Promise<void> {
    if (customerId && customerId !== now?.customerId && !(await db.brokerCustomer.findFirst({ where: { id: customerId, ...this.here(member) }, select: { id: true } }))) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
    if (listingId && listingId !== now?.listingId && !(await db.listing.findFirst({ where: { AND: [{ id: listingId }, await mayShow(db, member)] }, select: { id: true } }))) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
  }

  private async changed(db: Db, member: AuthMember, id: string, data: Prisma.BrokerDealUncheckedUpdateManyInput): Promise<void> {
    const { count } = await db.brokerDeal.updateMany({ where: { id, ...this.here(member) }, data });
    if (count === 0) throw refuse('DEAL_GONE', HttpStatus.NOT_FOUND);
  }

  /** One payment after the other: without the lock two at the same second would each count without the other. */
  private readonly hold = (db: Db, member: AuthMember, id: string): Promise<void> => this.changed(db, member, id, { updatedAt: new Date() });

  private async sumUp(db: Db, member: AuthMember, id: string): Promise<void> {
    const { _sum } = await db.brokerDealPayment.aggregate({ where: { dealId: id }, _sum: { amount: true } });
    await this.changed(db, member, id, { received: _sum.amount ?? 0n });
  }

  private readonly sealed = (input: DealInput) => sealedDeal(this.config.hashSecret, input);

  private line(row: Row, places: Map<string, OpenLine>): DealLine {
    return {
      id: row.id,
      kind: row.kind as DealKind,
      name: this.open(row.nameEncrypted) ?? '',
      property: places.get(row.listingId ?? '') ?? null,
      place: this.open(row.placeEncrypted),
      amount: orNull(row.amount),
      feeTotal: orNull(row.feeTotal),
      received: rupees(row.received),
      stage: row.stage as DealStage,
      stageAt: row.stageAt.toISOString(),
    };
  }
}

const dueWhere = (db: Db): Prisma.BrokerDealWhereInput => ({ stage: 'DONE', received: { lt: db.brokerDeal.fields.feeTotal } });

/** As a deal stands in the database. */
export const sealedDeal = (secret: string, { name, place, note, ...deal }: DealInput) => ({
  ...deal,
  nameEncrypted: sealWords(secret, name),
  searchKeys: searchKeys(secret, name, null),
  placeEncrypted: !deal.listingId && place ? sealWords(secret, place) : null,
  noteEncrypted: note ? sealWords(secret, note) : null,
  feeTotal: deal.feeKind && deal.fee !== null ? feeOf(deal.feeKind, deal.fee, deal.amount) : null,
});
