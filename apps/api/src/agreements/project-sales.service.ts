import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { EnquiryState, FeeKind, UnitState } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { openWords } from '../broker/broker-book.js';
import { MOST_CLAIMS } from '../broker/claims.service.js';
import { emptyPage, type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { Prisma, type ProjectDeal } from '../generated/prisma/client.js';
import { mayAdd, mayKeep, refuse } from '../listings/listing-refusal.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { givenLead, keysOf, tellWatchers } from '../projects/leads.service.js';
import { companyOf, projectCompany } from '../projects/project-company.js';

/** Of whom he registered: YOURS = new, SAME = he had them already, TAKEN = another broker was first, THEIRS = the builder knows them already. */
export interface SellerAnswer {
  state: 'YOURS' | 'SAME' | 'TAKEN' | 'THEIRS';
  by: string | null;
  at: string | null;
}
/** A customer whom a broker brings to a project (V3-9). */
export interface SellerCustomer {
  id: string;
  /** null = not in his book any more. */
  customer: { id: string; name: string } | null;
  at: string;
  /** From then on the builder has name and number. */
  givenAt: string | null;
  /** How the builder stands with them, while the agreement runs. */
  now: { status: EnquiryState; visit: { at: string; state: 'ASKED' | 'AGREED' | 'OFF' } | null; units: { name: string; status: UnitState }[] } | null;
}
/** A unit that a broker's customer bought; only a record (V3-8). */
export interface DealLine {
  id: string;
  unit: string;
  price: number | null;
  feeKind: FeeKind;
  fee: number;
  /** In rupees; null = a percent of a price that nobody wrote down. */
  amount: number | null;
  soldAt: string;
  /** The unit is free again. */
  undoneAt: string | null;
  /** The builder wrote down that it is paid, the broker that it came. */
  paidAt: string | null;
  gotAt: string | null;
}
export interface CompanyDeal extends DealLine {
  broker: string;
  project: { id: string; name: string | null };
  /** The agreement. */
  agreementId: string;
}
interface CompanyBroker {
  /** His newest agreement. */
  id: string;
  name: string;
  /** He sells something for the company now. */
  active: boolean;
  projects: number;
  /** Customers he registered, and those whose name and number the company has from him. */
  registered: number;
  given: number;
  deals: number;
  /** Commission of all deals, and what is not marked as paid. */
  amount: number;
  open: number;
}
export interface CompanyBrokers extends ListPage<CompanyBroker> {
  sums: { brokers: number; given: number; deals: number; open: number };
}
export const DEAL_STATES = ['open', 'paid'] as const;
export type DealState = (typeof DEAL_STATES)[number];

/**
 * What a broker sells of a builder's project (P2 "kis broker ne kitni lead / deal", V3-8, V3-9; Phase 6.7). Who registers a customer first has them; the company
 * reads name and number only when the broker gives them. A deal is written by the database when the unit is sold: a record, never a payment.
 */
@Injectable()
export class ProjectSalesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  async customers(member: AuthMember, agreementId: string, page: ListQuery): Promise<ListPage<SellerCustomer>> {
    mayKeep(member);
    const where = { agreementId, brokerId: member.userId } satisfies Prisma.ProjectClaimWhereInput;
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.projectClaim.findMany({ where: { AND: [where, from] }, ...rest, include: { customer: { select: { id: true, nameEncrypted: true, deletedAt: true } } } }), () => db.projectClaim.count({ where }));
      const rows = found.items.length
        ? await db.$queryRaw<{ id: string; status: EnquiryState; visit_at: Date | null; visit_state: 'ASKED' | 'AGREED' | 'OFF'; units: { name: string; status: UnitState }[] }[]>`SELECT * FROM project_claims_now(${found.items.map((c) => c.id)}::uuid[])`
        : [];
      return {
        ...found,
        items: found.items.map(({ id, customer, createdAt, givenAt }) => {
          const now = rows.find((r) => r.id === id);
          return {
            id,
            customer: customer && !customer.deletedAt ? { id: customer.id, name: openWords(this.config.hashSecret, customer.nameEncrypted) ?? '' } : null,
            at: createdAt.toISOString(),
            givenAt: givenAt?.toISOString() ?? null,
            now: now ? { status: now.status, visit: now.visit_at && { at: now.visit_at.toISOString(), state: now.visit_state }, units: now.units } : null,
          };
        }),
      };
    });
  }

  /** The database decides who was first (project_claim). */
  async register(member: AuthMember, agreementId: string, customerId: string): Promise<SellerAnswer> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const projectId = await selling(db, agreementId);
      const { phone } = await this.customer(db, customerId);
      const { customer: key } = keysOf(this.config.hashSecret, projectId, '', phone);
      const [answer] = await db.$queryRaw<{ state: SellerAnswer['state'] | 'GONE' | 'FULL'; by_name: string | null; at: Date | null }[]>`SELECT * FROM project_claim(${agreementId}::uuid, ${customerId}::uuid, ${key}, ${today(new Date())}, ${MOST_CLAIMS}::int)`;
      if (!answer || answer.state === 'GONE') throw refuse('AGREEMENT_GONE', HttpStatus.CONFLICT);
      if (answer.state === 'FULL') throw refuse('CLAIMS_FULL', HttpStatus.CONFLICT);
      return { state: answer.state, by: answer.by_name, at: answer.at?.toISOString() ?? null };
    });
  }

  /** Name and number of his customer go to the builder, whole and for good: from now on they are in the list of the company, marked as his. */
  async give(member: AuthMember, agreementId: string, claimId: string): Promise<void> {
    mayAdd(member);
    const leadId = await this.database.run(marketOf(member), async (db) => {
      const projectId = await selling(db, agreementId);
      const claim = await db.projectClaim.findFirst({ where: { id: claimId, agreementId, brokerId: member.userId } });
      if (!claim?.customerId) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
      const { name, phone } = await this.customer(db, claim.customerId);
      const lead = givenLead(this.config.hashSecret, projectId, name, phone);
      if (lead.customer !== claim.customerKey) throw refuse('CLAIM_CHANGED', HttpStatus.CONFLICT);
      const [given] = await db.$queryRaw<{ lead: string | null }[]>`SELECT project_claim_give(${claimId}::uuid, ${lead.name}, ${lead.phone}, ${lead.keys}::text[]) AS lead`;
      return given?.lead ?? null;
    });
    // Given already: a second tap is no mistake.
    if (leadId) await tellWatchers(this.database, this.live, leadId);
  }

  /** Of one agreement, for each of its two sides. */
  async dealsOf(member: AuthMember, agreementId: string, page: ListQuery): Promise<ListPage<DealLine>> {
    mayKeep(member);
    return this.database.run(marketOf(member), async (db) => {
      const where = { agreementId, agreement: { OR: [{ fromId: member.userId }, { toId: member.userId }] } } satisfies Prisma.ProjectDealWhereInput;
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.projectDeal.findMany({ where: { AND: [where, from] }, ...rest }), () => db.projectDeal.count({ where }));
      return { ...found, items: found.items.map(dealLine) };
    });
  }

  /** "The commission came": the broker writes it down once. */
  async got(member: AuthMember, agreementId: string, id: string): Promise<void> {
    mayKeep(member);
    const to = await this.database.run(marketOf(member), async (db) => {
      const { count } = await db.projectDeal.updateMany({ where: { id, agreementId, brokerId: member.userId, gotAt: null, undoneAt: null }, data: { gotAt: new Date() } });
      if (count === 0) throw refuse('AGREEMENT_CHANGED', HttpStatus.CONFLICT);
      return db.agreement.findUniqueOrThrow({ where: { id: agreementId }, select: { fromId: true } });
    });
    this.live.tell(to.fromId, 'agreements');
  }

  /** Which broker brought how many customers and deals: for the owner of the company. */
  async brokers(member: AuthMember, page: ListQuery): Promise<CompanyBrokers> {
    return this.database.run(marketOf(member), async (db) => {
      if (!(await companyOf(db))) return { ...emptyPage(), sums: { brokers: 0, given: 0, deals: 0, open: 0 } };
      await projectCompany(db);
      const [sums] = await db.$queryRaw<{ brokers: number; given: number; deals: number; open: Prisma.Decimal | null }[]>`SELECT count(*)::int AS brokers, COALESCE(sum(given), 0)::int AS given, COALESCE(sum(deals), 0)::int AS deals, sum(open_amount) AS open FROM company_brokers()`;
      const found = await readListPage(
        member.role,
        page,
        'desc',
        ({ where, orderBy, skip, take }) => {
          const id = where.id && ('lt' in where.id ? Prisma.sql`WHERE id < ${where.id.lt}::uuid` : Prisma.sql`WHERE id > ${where.id.gt}::uuid`);
          return db.$queryRaw<BrokerRow[]>`SELECT * FROM company_brokers() ${id ?? Prisma.empty} ORDER BY id ${orderBy.id === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`} OFFSET ${skip} LIMIT ${take}`;
        },
        async () => sums?.brokers ?? 0,
      );
      return {
        ...found,
        items: found.items.map(({ id, name, active, projects, registered, given, deals, amount, open_amount }) => ({ id, name, active, projects, registered, given, deals, amount: Number(amount), open: Number(open_amount) })),
        sums: { brokers: sums?.brokers ?? 0, given: sums?.given ?? 0, deals: sums?.deals ?? 0, open: Number(sums?.open ?? 0) },
      };
    });
  }

  /** The commission record of the company: all, still to pay, or paid. */
  async deals(member: AuthMember, state: DealState | undefined, page: ListQuery): Promise<ListPage<CompanyDeal>> {
    return this.database.run(marketOf(member), async (db) => {
      if (!(await companyOf(db))) return emptyPage<CompanyDeal>();
      const { id: companyId } = await projectCompany(db);
      const where = { project: { companyId }, ...(state === 'open' ? { paidAt: null, undoneAt: null } : state === 'paid' ? { paidAt: { not: null } } : {}) } satisfies Prisma.ProjectDealWhereInput;
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.projectDeal.findMany({ where: { AND: [where, from] }, ...rest, include: { project: { select: { id: true, name: true } } } }), () => db.projectDeal.count({ where }));
      return { ...found, items: found.items.map((d) => ({ ...dealLine(d), broker: d.brokerName, project: d.project, agreementId: d.agreementId })) };
    });
  }

  /** "Commission paid": the builder writes it down once. No money goes through Aangan. */
  async paid(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const to = await this.database.run(marketOf(member), async (db) => {
      const { id: companyId } = await projectCompany(db);
      const [deal] = await db.projectDeal.updateManyAndReturn({ where: { id, project: { companyId }, paidAt: null, undoneAt: null }, data: { paidAt: new Date() }, select: { brokerId: true, projectId: true, unitName: true } });
      if (!deal) throw refuse('AGREEMENT_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'project.fee_paid', entityType: 'project', entityId: deal.projectId, details: { unit: deal.unitName } });
      return deal.brokerId;
    });
    this.live.tell(to, 'agreements');
  }

  /** Of his own book, with a number. */
  private async customer(db: Db, id: string): Promise<{ name: string; phone: string }> {
    const row = await db.brokerCustomer.findFirst({ where: { id, deletedAt: null }, select: { nameEncrypted: true, phoneEncrypted: true } });
    if (!row) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
    const phone = openWords(this.config.hashSecret, row.phoneEncrypted);
    if (!phone) throw refuse('CUSTOMER_NO_PHONE', HttpStatus.CONFLICT);
    return { name: openWords(this.config.hashSecret, row.nameEncrypted) ?? '', phone: phone.slice(-10) };
  }
}
interface BrokerRow {
  id: string;
  name: string;
  active: boolean;
  projects: number;
  registered: number;
  given: number;
  deals: number;
  amount: Prisma.Decimal;
  open_amount: Prisma.Decimal;
}

/** The project this broker sells by the agreement now. */
async function selling(db: Db, agreementId: string): Promise<string> {
  const [row] = await db.$queryRaw<{ id: string | null }[]>`SELECT project_of_seller(${agreementId}::uuid) AS id`;
  if (!row?.id) throw refuse('AGREEMENT_GONE', HttpStatus.CONFLICT);
  return row.id;
}
export const dealLine = (d: ProjectDeal): DealLine => ({
  id: d.id,
  unit: d.unitName,
  price: d.price === null ? null : Number(d.price),
  feeKind: d.feeKind as FeeKind,
  fee: Number(d.fee),
  amount: d.amount === null ? null : Number(d.amount),
  soldAt: d.soldAt.toISOString(),
  undoneAt: d.undoneAt?.toISOString() ?? null,
  paidAt: d.paidAt?.toISOString() ?? null,
  gotAt: d.gotAt?.toISOString() ?? null,
});
