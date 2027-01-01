import { HttpStatus, Injectable } from '@nestjs/common';
import type { PaidPlace, PlanTerms, PlanTier } from '@aangan/validation';
import { withTests } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import type { FileSize } from '../files/file-links.js';
import { type AccountRole, Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { type OpenedFile, TicketFilesService } from '../tickets/ticket-files.service.js';
import { pendingUntil } from '../places/place-run.js';
import { refusePayment } from './payment.errors.js';
import { paidLine } from './bill-paper.js';
import { world } from './payment-list.service.js';
import { alone, type Bill, runForAll, switchOff } from './plan-of-bill.js';

export interface CheckRow {
  id: string;
  number: string;
  state: string;
  member: { id: string; fullName: string; role: AccountRole };
  /** One of the two: a plan, or a place (Phase 11.9). */
  tier: PlanTier | null;
  what: PaidPlace | null;
  name: PlanTerms['name'];
  days: number | null;
  paise: number;
  utr: string;
  sentAt: string;
  /** What he bought runs until then without a look at the money; null = it does not run. */
  until: string | null;
  photo: boolean;
  decidedAt: string | null;
  reason: string | null;
}

const SYSTEM: DbActor = { kind: 'system', reason: 'a payment is looked at' };
/** So long a decided one stays on this list; for ever in the list of all payments. */
const SHOWN = Prisma.sql`now() - interval '7 days'`;
const WAITS = Prisma.sql`p.state IN ('WAITING', 'EXPIRED')`;
/** The open ones, the longest waiting on top; then the decided ones, the newest on top. */
const PLACE = Prisma.sql`CASE WHEN ${WAITS} THEN 0 ELSE 1 END, CASE WHEN ${WAITS} THEN extract(epoch FROM p.sent_at) ELSE - extract(epoch FROM p.decided_at) END, p.id`;

/** "UPI check" (V5-18; Phase 11.5): Super Admin, or the Finance Manager (Phase 11.7), looks into the bank app and says whether the money is there. */
@Injectable()
export class PaymentCheckService {
  constructor(
    private readonly database: DatabaseService,
    private readonly files: TicketFilesService,
    private readonly live: LiveEvents,
  ) {}

  /** How many wait: the red number on the tab. */
  waiting(admin: AuthMember): Promise<number> {
    return this.database.run(withTests(admin), (db) => db.payment.count({ where: { AND: [world(admin, false), { provider: 'UPI', state: { in: ['WAITING', 'EXPIRED'] } }] } }));
  }

  /** Those of the test accounts are a list of their own, never between the real ones; staff have only their own side (the database). */
  async list(admin: AuthMember, { test, ...query }: ListQuery & { test: boolean }): Promise<ListPage<CheckRow>> {
    const mine = Prisma.sql`p.provider = 'UPI' AND ${admin.role === 'STAFF' ? Prisma.sql`true` : Prisma.sql`p.is_test = ${test}`} AND (${WAITS} OR p.decided_at > ${SHOWN})`;
    return this.database.run(withTests(admin), async (db) => {
      const page = await readListPage(
        admin.role,
        query,
        'asc',
        async ({ where, orderBy, skip, take }) => {
          const up = orderBy.id === 'asc';
          const from = where.id ? Prisma.sql`(${PLACE}) ${up ? Prisma.sql`>` : Prisma.sql`<`} (SELECT ${PLACE} FROM payments p WHERE p.id = ${query.cursor}::uuid)` : Prisma.sql`true`;
          const way = up ? Prisma.sql`ASC` : Prisma.sql`DESC`;
          const ids = await db.$queryRaw<{ id: string }[]>`
            SELECT id FROM (SELECT p.id, row_number() OVER (ORDER BY ${PLACE}) AS n FROM payments p WHERE ${mine} AND ${from}) p ORDER BY n ${way} LIMIT ${take} OFFSET ${skip}`;
          const rows = await db.payment.findMany({ where: { id: { in: ids.map((r) => r.id) } } });
          return ids.map(({ id }) => rows.find((r) => r.id === id)!);
        },
        async () => Number((await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM payments p WHERE ${mine}`)[0]?.n ?? 0),
      );
      const now = new Date();
      const running = await db.subscription.findMany({ where: { paymentId: { in: page.items.map((r) => r.id) }, state: 'PROVISIONAL', endsAt: { gt: now } }, select: { paymentId: true, endsAt: true } });
      const places = await pendingUntil(db, page.items.flatMap((r) => (r.kind === 'PLAN' ? [] : [r.id])));
      return { ...page, items: page.items.map((row) => rowOf(row, running.find((s) => s.paymentId === row.id)?.endsAt ?? places.get(row.id) ?? null)) };
    });
  }

  async photo(admin: AuthMember, id: string, size: FileSize): Promise<OpenedFile & { id: string }> {
    const bill = await this.database.run(withTests(admin), (db) => db.payment.findUnique({ where: { id }, select: { photoId: true } }));
    if (!bill?.photoId) throw refusePayment('BILL_NOT_FOUND', HttpStatus.NOT_FOUND);
    return { id: bill.photoId, ...(await this.files.open({ id: bill.photoId, kind: 'PHOTO' }, size)) };
  }

  /** "Payment received": the plan or the place stays for all its days. Right also when it was said before that it is not there. It is final. */
  found(admin: AuthMember, id: string): Promise<void> {
    return this.decide(admin, id, 'PAID', null, (db, bill, now) => runForAll(db, bill, now));
  }

  /** "Not received": it is off at once; the member reads why. */
  notFound(admin: AuthMember, id: string, reason: string): Promise<void> {
    return this.decide(admin, id, 'REFUSED', reason, (db, bill, now) => switchOff(db, bill, now));
  }

  private async decide(admin: AuthMember, id: string, state: 'PAID' | 'REFUSED', reason: string | null, then: (db: Db, bill: Bill, now: Date) => Promise<void>): Promise<void> {
    // Read as himself: the database shows staff no payment without the right, and none of the other side (real / test).
    const first = await this.database.run(withTests(admin), (db) => db.payment.findUnique({ where: { id }, select: { userId: true } }));
    if (!first) throw refusePayment('BILL_NOT_FOUND', HttpStatus.NOT_FOUND);
    const userId = await this.database
      .run(SYSTEM, async (db) => {
        await alone(db, first.userId);
        const bill = await db.payment.findUniqueOrThrow({ where: { id } });
        // Two of the team at the same moment: the second one learns that it is done.
        if (bill.state === state || bill.state === 'PAID') throw refusePayment('BILL_DECIDED', HttpStatus.CONFLICT);
        if (bill.provider !== 'UPI' || bill.state === 'NEW' || bill.state === 'CANCELLED') throw refusePayment('BILL_CLOSED', HttpStatus.CONFLICT);
        const now = new Date();
        await db.payment.update({ where: { id }, data: { state, reason, decidedAt: now, decidedBy: admin.userId } });
        await then(db, bill, now);
        await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: state === 'PAID' ? 'payment.found' : 'payment.not_found', entityType: 'user', entityId: bill.userId, details: { bill: bill.number, ...(reason && { reason }) } });
        return bill.userId;
      })
      .catch((error: unknown) => {
        // Not found before, and somebody else has used the number since: it cannot count for two.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw refusePayment('UTR_USED', HttpStatus.CONFLICT);
        throw error;
      });
    this.live.tell(userId, 'account');
    this.live.tell(userId, 'payments');
    await tellPaymentTeam(this.database, this.live);
  }
}

/** The open lists of Super Admin and of the Finance Manager ask again. */
export async function tellPaymentTeam(database: DatabaseService, live: LiveEvents): Promise<void> {
  for (const { id } of await database.run(SYSTEM, (db) => db.user.findMany({ where: { status: 'ACTIVE', OR: [{ role: 'SUPER_ADMIN' }, { role: 'STAFF', staffRole: { rights: { has: 'finance.view' } } }] }, select: { id: true } }))) live.tell(id, 'payments');
}

function rowOf(row: Bill, until: Date | null): CheckRow {
  const { tier, what, name, days } = paidLine(row);
  return {
    id: row.id,
    number: row.number,
    state: row.state,
    member: { id: row.userId, fullName: row.payerName, role: row.role },
    tier,
    what,
    name,
    days,
    paise: row.amountPaise,
    utr: row.transactionId ?? '',
    sentAt: (row.sentAt ?? row.createdAt).toISOString(),
    until: row.state === 'WAITING' ? (until?.toISOString() ?? null) : null,
    photo: row.photoId !== null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    reason: row.reason,
  };
}
