import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { teamNames } from '../account/deciders.js';
import { withTests } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { indiaDay } from '../common/india-day.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService } from '../database/database.service.js';
import type { AccountRole, Prisma } from '../generated/prisma/client.js';
import { memberSearch } from '../search/member-search.js';
import { type BillPaper, billPaper, type PaidLine, paidLine } from './bill-paper.js';
import { refusePayment } from './payment.errors.js';

export const PAY_SHOWS = ['PAID', 'WAITING', 'REFUSED', 'UNPAID'] as const;
export type PayShow = (typeof PAY_SHOWS)[number];
/** One payment on the list: every one in the same form (V5-17). */
export interface PaymentLine extends PaidLine {
  member: { id: string; fullName: string; firm: string | null; role: AccountRole };
  transactionId: string | null;
}
export interface PaymentNumbers extends Record<PayShow, number> {
  /** All but the bills that nobody paid. */
  total: number;
  /** Since the first day of this month, in paise. */
  month: { paise: number; n: number };
}
export interface PaymentFull extends PaymentLine {
  sentAt: string | null;
  decidedAt: string | null;
  /** null = the payment company said it, or nobody yet. */
  decidedBy: string | null;
  reason: string | null;
  photo: boolean;
  test: boolean;
  bill: BillPaper | null;
}

const STATES: Record<PayShow, string[]> = { PAID: ['PAID'], WAITING: ['WAITING', 'EXPIRED'], REFUSED: ['REFUSED'], UNPAID: ['NEW', 'CANCELLED'] };
const SENT = ['PAID', 'WAITING', 'EXPIRED', 'REFUSED'];
const numberOf = (q: string): string[] => {
  const [, test, digits] = /^(?:inv|(test))?[\s-]*(\d{1,9})$/i.exec(q) ?? [];
  return digits ? (test ? [`TEST-${digits}`] : [`INV-${digits}`, `TEST-${digits}`]) : [];
};

/** "Payments aur invoices" (P1, P7 Finance Manager; Phase 11.7): every payment of the members, for good. Nothing here changes one. */
@Injectable()
export class PaymentListService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(by: AuthMember, { show, q, test, ...page }: ListQuery & { show?: PayShow; q?: string; test: boolean }): Promise<ListPage<PaymentLine>> {
    const where: Prisma.PaymentWhereInput = { AND: [world(by, test), { state: { in: show ? STATES[show] : SENT } }, q ? this.search(by, q) : {}] };
    return this.database.run(withTests(by), async (db) => {
      const found = await readListPage(
        by.role,
        page,
        'desc',
        ({ where: from, ...rest }) => db.payment.findMany({ where: { AND: [where, from] }, ...rest }),
        () => db.payment.count({ where }),
      );
      return { ...found, items: found.items.map(lineOf) };
    });
  }

  async numbers(by: AuthMember, test: boolean): Promise<PaymentNumbers> {
    const first = new Date(`${indiaDay(new Date()).slice(0, 8)}01T00:00:00+05:30`);
    return this.database.run(withTests(by), async (db) => {
      const groups = await db.payment.groupBy({ by: ['state'], where: world(by, test), _count: true });
      const month = await db.payment.aggregate({ where: { AND: [world(by, test), { state: 'PAID', decidedAt: { gte: first } }] }, _sum: { amountPaise: true }, _count: true });
      const count = (states: string[]) => groups.reduce((n, g) => (states.includes(g.state) ? n + g._count : n), 0);
      const { PAID, WAITING, REFUSED, UNPAID } = STATES;
      return { PAID: count(PAID), WAITING: count(WAITING), REFUSED: count(REFUSED), UNPAID: count(UNPAID), total: count(SENT), month: { paise: month._sum.amountPaise ?? 0, n: month._count } };
    });
  }

  async one(by: AuthMember, id: string): Promise<PaymentFull> {
    return this.database.run(withTests(by), async (db) => {
      const row = await db.payment.findUnique({ where: { id } });
      if (!row) throw refusePayment('BILL_NOT_FOUND', HttpStatus.NOT_FOUND);
      return {
        ...lineOf(row),
        sentAt: row.sentAt?.toISOString() ?? null,
        decidedAt: row.decidedAt?.toISOString() ?? null,
        decidedBy: (await teamNames(db, [row.decidedBy])).get(row.decidedBy) ?? null,
        reason: row.reason,
        photo: row.photoId !== null,
        test: row.isTest,
        bill: await billPaper(db, row),
      };
    });
  }

  /** The number of the bill or of the payment, a name on a bill; for who may open members also the member as he is now. */
  private search(by: AuthMember, q: string): Prisma.PaymentWhereInput {
    const has = { contains: q, mode: 'insensitive' } as const;
    const staff = by.role === 'STAFF';
    return { OR: [{ number: { in: numberOf(q) } }, { transactionId: q.replace(/\s/g, '') }, { payerName: has }, { payerFirm: has }, ...(staff && !by.rights.includes('members.view') ? [] : [{ user: memberSearch(this.config.hashSecret, q, staff) }])] };
  }
}

/** Super Admin asks for the real ones or for those of the test accounts; staff have only their own side, the database keeps it so. */
export const world = (by: AuthMember, test: boolean): Prisma.PaymentWhereInput => (by.role === 'STAFF' ? {} : { isTest: test });

const lineOf = (row: Parameters<typeof paidLine>[0]): PaymentLine => ({ ...paidLine(row), member: { id: row.userId, fullName: row.payerName, firm: row.payerFirm, role: row.role }, transactionId: row.transactionId });
