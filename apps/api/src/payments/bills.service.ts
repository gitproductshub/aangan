import { isDeepStrictEqual } from 'node:util';
import { HttpStatus, Injectable } from '@nestjs/common';
import { isFreePlan, isUtr, PLAN_ROLES, PLAN_TIERS, type PlanTerms, type PlanTier, upiLink } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import type { FileSize } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import type { Sent } from '../listings/file-keeper.service.js';
import { LiveEvents } from '../live/live-events.js';
import { PlansService } from '../plans/plans.service.js';
import { type OpenedFile, TicketFilesService } from '../tickets/ticket-files.service.js';
import { refusePayment } from './payment.errors.js';
import { PaymentSettingsService, qrOf } from './payment-settings.service.js';
import { PROVISIONAL_MS, startOf } from './plan-days.js';

type BillState = 'NEW' | 'WAITING' | 'PAID' | 'REFUSED' | 'EXPIRED' | 'CANCELLED';
/** One bill as the member sees it: every payment has the same form, however it was paid (V5-18). */
interface MyBill {
  id: string;
  /** INV-1001 */
  number: string;
  state: BillState;
  tier: PlanTier;
  name: PlanTerms['name'];
  days: number;
  paise: number;
  at: string;
  transactionId: string | null;
  sentAt: string | null;
  /** The number was sent: until then the plan runs without a look at the money. */
  until: string | null;
  photo: boolean;
  reason: string | null;
}
export interface MyBillFull extends MyBill {
  /** When the plan starts: now, or after the plan he has. null = now. */
  starts: string | null;
  /** The plan of this payment is on now, for 24 hours or for all its days. */
  runs: boolean;
  /** Only while it is open: where to pay. null = payment is not open for him now. */
  pay: { id: string; name: string; link: string; qr: string } | null;
}
/** Can he pay now, and is one of his payments looked at? */
export interface PayNow {
  open: boolean;
  waiting: MyBill | null;
}

const SYSTEM: DbActor = { kind: 'system', reason: 'payment of a member' };
const OPEN: BillState[] = ['NEW', 'WAITING'];
type Row = Prisma.PaymentGetPayload<object>;

/** The bills of a member and how they are paid (V5-17/18; Phase 11.4). Every amount is worked out here, never taken from the screen. */
@Injectable()
export class BillsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly plans: PlansService,
    private readonly settings: PaymentSettingsService,
    private readonly files: TicketFilesService,
    private readonly live: LiveEvents,
  ) {}

  async now(member: AuthMember): Promise<PayNow> {
    const [way, waiting] = await Promise.all([this.settings.wayFor(member), this.database.run(SYSTEM, (db) => waitingOf(db, member.userId))]);
    return { open: way !== null, waiting: waiting && viewOf(waiting) };
  }

  /** The bill for this plan. The one that is still open for the same thing is taken again; another open one is put away. */
  async open(member: AuthMember, tier: PlanTier): Promise<{ id: string }> {
    const way = await this.settings.wayFor(member);
    if (!way) throw refusePayment('PAY_SOON', HttpStatus.CONFLICT);
    const role = PLAN_ROLES.find((r) => r === member.role);
    const plan = role && !isFreePlan(role, tier) ? await this.plans.one(role, tier) : null;
    if (!role || !plan?.on || plan.price <= 0) throw refusePayment('PAY_PLAN_GONE', HttpStatus.CONFLICT);
    const { name, price, days, limits, features } = plan;
    const item = { name, price, days, limits, features };
    const bill = { kind: 'PLAN', role, tier, amountPaise: price * 100, provider: way.provider, mode: way.mode };
    return this.database.run(SYSTEM, async (db) => {
      await alone(db, member.userId);
      if (await waitingOf(db, member.userId)) throw refusePayment('PAY_WAITS', HttpStatus.CONFLICT);
      const before = await db.payment.findFirst({ where: { userId: member.userId, kind: 'PLAN', state: 'NEW' } });
      if (before && isDeepStrictEqual(before.item, JSON.parse(JSON.stringify(item))) && Object.entries(bill).every(([key, value]) => before[key as keyof typeof bill] === value)) return { id: before.id };
      if (before) await db.payment.update({ where: { id: before.id }, data: { state: 'CANCELLED' } });
      return db.payment.create({ data: { ...bill, userId: member.userId, item: item as unknown as Prisma.InputJsonObject }, select: { id: true } });
    });
  }

  async one(member: AuthMember, id: string): Promise<MyBillFull> {
    const { bill, starts, runs } = await this.database.run(SYSTEM, async (db) => {
      const row = await his(db, member, id);
      const now = new Date();
      const plan = await db.subscription.count({ where: { paymentId: id, state: { not: 'OFF' }, startsAt: { lte: now }, endsAt: { gt: now } } });
      return { bill: row, starts: row.state === 'NEW' ? await this.starts(db, row, now) : null, runs: plan > 0 };
    });
    const way = bill.state === 'NEW' ? await this.settings.wayFor(member) : null;
    const link = way && upiLink({ ...way.upi, paise: bill.amountPaise, note: `Aangan ${bill.number}` });
    return {
      ...viewOf(bill),
      starts: starts && starts.getTime() > Date.now() ? starts.toISOString() : null,
      runs,
      pay: way && link ? { ...way.upi, link, qr: await qrOf(link) } : null,
    };
  }

  /**
   * He has paid and types the number of the payment. The plan runs at once for 24 hours (V5-18), or from the day his plan of now is over.
   * While it waits he can put a wrong number right; the 24 hours stay as they began.
   */
  async sent(member: AuthMember, id: string, utr: string): Promise<void> {
    if (!isUtr(utr)) throw refusePayment('UTR_WRONG');
    const way = await this.settings.wayFor(member);
    await this.database
      .run(SYSTEM, async (db) => {
        await alone(db, member.userId);
        const bill = await his(db, member, id);
        if (bill.state === 'WAITING' && bill.transactionId === utr) return;
        if (!OPEN.includes(bill.state as BillState)) throw refusePayment('BILL_CLOSED', HttpStatus.CONFLICT);
        if (!way && bill.state === 'NEW') throw refusePayment('PAY_SOON', HttpStatus.CONFLICT);
        if (bill.state === 'NEW' && (await waitingOf(db, member.userId))) throw refusePayment('PAY_WAITS', HttpStatus.CONFLICT);
        // Looked at before and not found: the same number does not open a plan again.
        if ((await db.payment.count({ where: { userId: member.userId, transactionId: utr } })) > 0) throw refusePayment('UTR_USED', HttpStatus.CONFLICT);
        const now = new Date();
        const user = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { status: true } });
        const wasDemo = user.status === 'DEMO' || user.status === 'DEMO_EXPIRED';
        await db.payment.update({ where: { id }, data: { transactionId: utr, ...(bill.state === 'NEW' ? { state: 'WAITING', sentAt: now, payTo: way?.upi.id, wasDemo } : {}) } });
        await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'payment.sent', entityType: 'payment', entityId: id, details: { bill: bill.number } });
        if (bill.state === 'NEW') await this.provisional(db, bill, now);
      })
      .catch((error: unknown) => {
        // Somebody else sent the same number, also in the same second: the database lets in only one.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw refusePayment('UTR_USED', HttpStatus.CONFLICT);
        throw error;
      });
    // The account may be open now, and the page of the plan says something else.
    this.live.tell(member.userId, 'account');
    this.live.tell(member.userId, 'payments');
  }

  /** A picture of the payment, only if he likes: it helps when the number is not found. A new one takes the place of the old one. */
  async addPhoto(member: AuthMember, id: string, body: Sent): Promise<void> {
    const mayAdd = (db: Db) => his(db, member, id).then((bill) => {
      if (!OPEN.includes(bill.state as BillState)) throw refusePayment('BILL_CLOSED', HttpStatus.CONFLICT);
      return bill;
    });
    await this.files.store(
      'PHOTO',
      body,
      () => this.database.run(SYSTEM, mayAdd),
      ({ id: photoId }) =>
        this.database.run(SYSTEM, async (db) => {
          await alone(db, member.userId);
          await mayAdd(db);
          await db.payment.update({ where: { id }, data: { photoId } });
        }),
    );
  }
  async photo(member: AuthMember, id: string, size: FileSize): Promise<OpenedFile & { id: string }> {
    const { photoId } = await this.database.run(SYSTEM, (db) => his(db, member, id));
    if (!photoId) throw refusePayment('BILL_NOT_FOUND', HttpStatus.NOT_FOUND);
    return { id: photoId, ...(await this.files.open({ id: photoId, kind: 'PHOTO' }, size)) };
  }

  /** Nobody looked for 24 hours: the plan is off again. The payment stays on the list of Aangan and can still be found right. Whose screens change. */
  async overdue(now = new Date()): Promise<string[]> {
    const late = await this.database.run(SYSTEM, (db) => db.payment.findMany({ where: { state: 'WAITING', sentAt: { lte: new Date(now.getTime() - PROVISIONAL_MS) } }, select: { id: true, userId: true }, take: 100 }));
    const told: string[] = [];
    for (const { id, userId } of late) {
      const done = await this.database.run(SYSTEM, async (db) => {
        await alone(db, userId);
        const { count } = await db.payment.updateMany({ where: { id, state: 'WAITING' }, data: { state: 'EXPIRED' } });
        if (count === 1) {
          await this.off(db, id);
          await writeAudit(db, { actorUserId: null, actorRole: null, action: 'payment.overdue', entityType: 'payment', entityId: id });
        }
        return count === 1;
      });
      if (done) told.push(userId);
    }
    return told;
  }

  private async starts(db: Db, bill: Row, now: Date): Promise<Date> {
    return startOf(bill.tier ?? '', await db.subscription.findMany({ where: { userId: bill.userId, state: { not: 'OFF' }, endsAt: { gt: now } }, select: { tier: true, startsAt: true, endsAt: true } }), now);
  }

  /** 24 hours of the plan before the money was looked at. When the plan of now runs longer than that, nothing has to be opened. */
  private async provisional(db: Db, bill: Row, now: Date): Promise<void> {
    const startsAt = await this.starts(db, bill, now);
    const endsAt = new Date(now.getTime() + PROVISIONAL_MS);
    if (startsAt >= endsAt) return;
    await db.subscription.create({ data: { userId: bill.userId, role: bill.role, tier: bill.tier!, terms: bill.item as Prisma.InputJsonObject, state: 'PROVISIONAL', startsAt, endsAt, paymentId: bill.id } });
    // With a plan the account is open like every other: the demo is over, or behind him.
    if (startsAt <= now) await db.user.updateMany({ where: { id: bill.userId, status: { in: ['DEMO', 'DEMO_EXPIRED'] } }, data: { status: 'ACTIVE' } });
  }

  /** The plan of this payment is off again, and without another one the account is what it was before: in its demo, or after it. */
  private async off(db: Db, id: string): Promise<void> {
    const now = new Date();
    await db.subscription.updateMany({ where: { paymentId: id, state: 'PROVISIONAL' }, data: { state: 'OFF' } });
    const { userId, wasDemo } = await db.payment.findUniqueOrThrow({ where: { id }, select: { userId: true, wasDemo: true } });
    if (!wasDemo || (await db.subscription.count({ where: { userId, state: { not: 'OFF' }, endsAt: { gt: now } } })) > 0) return;
    await db.user.updateMany({ where: { id: userId, status: 'ACTIVE' }, data: { status: 'DEMO' } });
    // Suspended meanwhile: so it opens again later.
    await db.user.updateMany({ where: { id: userId, statusBeforeHold: 'ACTIVE' }, data: { statusBeforeHold: 'DEMO' } });
  }
}

/** One after the other for one member: two taps, or two phones, never open two plans. */
const alone = (db: Db, userId: string) => db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`payments:${userId}`}, 0))`;
const waitingOf = (db: Db, userId: string) => db.payment.findFirst({ where: { userId, kind: 'PLAN', state: 'WAITING' }, orderBy: { id: 'desc' } });
async function his(db: Db, member: AuthMember, id: string): Promise<Row> {
  const bill = await db.payment.findFirst({ where: { id, userId: member.userId, kind: 'PLAN' } });
  if (!bill) throw refusePayment('BILL_NOT_FOUND', HttpStatus.NOT_FOUND);
  return bill;
}
function viewOf(row: Row): MyBill {
  const { name, days } = row.item as unknown as PlanTerms;
  return {
    id: row.id,
    number: row.number,
    state: row.state as BillState,
    tier: PLAN_TIERS.find((t) => t === row.tier)!,
    name,
    days,
    paise: row.amountPaise,
    at: row.createdAt.toISOString(),
    transactionId: row.transactionId,
    sentAt: row.sentAt?.toISOString() ?? null,
    until: row.state === 'WAITING' && row.sentAt ? new Date(row.sentAt.getTime() + PROVISIONAL_MS).toISOString() : null,
    photo: row.photoId !== null,
    reason: row.reason,
  };
}
