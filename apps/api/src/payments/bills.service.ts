import { isDeepStrictEqual } from 'node:util';
import { HttpStatus, Injectable } from '@nestjs/common';
import { isFreePlan, isUtr, PLAN_ROLES, PLAN_TIERS, type PlanTerms, type PlanTier, upiLink } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import type { FileSize } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import type { Sent } from '../listings/file-keeper.service.js';
import { LiveEvents } from '../live/live-events.js';
import { PlansService } from '../plans/plans.service.js';
import { type OpenedFile, TicketFilesService } from '../tickets/ticket-files.service.js';
import { type BillPaper, billPaper, type PaidLine, paidLine } from './bill-paper.js';
import { CompanyPayService } from './company-pay.service.js';
import { tellPaymentTeam } from './payment-check.service.js';
import { refusePayment } from './payment.errors.js';
import { PaymentSettingsService, type PayWay, qrOf } from './payment-settings.service.js';
import { PROVISIONAL_MS } from './plan-days.js';
import { alone, beginOf, type Bill, runForADay, switchOff, trusted } from './plan-of-bill.js';

type BillState = 'NEW' | 'WAITING' | 'PAID' | 'REFUSED' | 'EXPIRED' | 'CANCELLED';
/** One bill as the member sees it: every payment has the same form, however it was paid (V5-18). */
interface MyBill extends PaidLine {
  state: BillState;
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
  /** The 24 hours before the money was looked at. false = too many of his payments were not found, so the plan starts only when this one is. */
  trusted: boolean;
  /** Only while it is open: where to pay. `company` = on the page of Razorpay or Cashfree. null = payment is not open for him now, or it comes another way since. */
  pay: { id: string; name: string; link: string; qr: string } | { company: string; started: boolean } | null;
  /** To print or save, once the money is there. */
  paper: BillPaper | null;
}
/** Can he pay now, and is one of his payments looked at? */
export interface PayNow {
  open: boolean;
  waiting: MyBill | null;
}

const SYSTEM: DbActor = { kind: 'system', reason: 'payment of a member' };
const OPEN: BillState[] = ['NEW', 'WAITING'];
/** On his list stands what he paid, and what he can still pay. */
const LISTED: BillState[] = ['NEW', 'WAITING', 'EXPIRED', 'PAID', 'REFUSED'];

/** The bills of a member and how they are paid (V5-17/18; Phase 11.4). Every amount is worked out here, never taken from the screen. */
@Injectable()
export class BillsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly plans: PlansService,
    private readonly settings: PaymentSettingsService,
    private readonly files: TicketFilesService,
    private readonly live: LiveEvents,
    private readonly company: CompanyPayService,
  ) {}

  async now(member: AuthMember): Promise<PayNow> {
    const [way, waiting] = await Promise.all([this.settings.wayFor(member), this.database.run(SYSTEM, (db) => waitingOf(db, member.userId))]);
    return { open: way !== null, waiting: waiting && viewOf(waiting) };
  }

  /** All his bills, the newest on top (Common p3 "Billing"; Phase 11.7). */
  list(member: AuthMember, query: ListQuery): Promise<ListPage<PaidLine>> {
    const where = { userId: member.userId, state: { in: LISTED } };
    return this.database.run(SYSTEM, async (db) => {
      const page = await readListPage(
        member.role,
        query,
        'desc',
        ({ where: from, ...rest }) => db.payment.findMany({ where: { AND: [where, from] }, ...rest }),
        () => db.payment.count({ where }),
      );
      return { ...page, items: page.items.map(paidLine) };
    });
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
    const openOne = (db: Db) => db.payment.findFirst({ where: { userId: member.userId, kind: 'PLAN', state: 'NEW' } });
    const same = (before: Bill) => isDeepStrictEqual(before.item, JSON.parse(JSON.stringify(item))) && Object.entries(bill).every(([key, value]) => before[key as keyof typeof bill] === value);
    // On the page of a company he could still pay the old bill: first that one is shut. Paid a moment ago: then it is that one he sees.
    const old = await this.database.run(SYSTEM, openOne);
    if (old && !same(old) && (await this.company.shut(old))) return { id: old.id };
    return this.database.run(SYSTEM, async (db) => {
      await alone(db, member.userId);
      if (await waitingOf(db, member.userId)) throw refusePayment('PAY_WAITS', HttpStatus.CONFLICT);
      const before = await openOne(db);
      if (before && same(before)) return { id: before.id };
      // Another phone opened a page of a company in this second.
      if (before?.gatewayRef && !old?.gatewayRef) throw refusePayment('PAY_WAITS', HttpStatus.CONFLICT);
      if (before) await db.payment.update({ where: { id: before.id }, data: { state: 'CANCELLED' } });
      return db.payment.create({ data: { ...bill, userId: member.userId, item: item as unknown as Prisma.InputJsonObject }, select: { id: true } });
    });
  }

  async one(member: AuthMember, id: string): Promise<MyBillFull> {
    const { bill, starts, runs, open, paper } = await this.database.run(SYSTEM, async (db) => {
      const row = await his(db, member, id);
      const now = new Date();
      const plan = await db.subscription.count({ where: { paymentId: id, state: { not: 'OFF' }, startsAt: { lte: now }, endsAt: { gt: now } } });
      return { bill: row, starts: row.state === 'NEW' ? await beginOf(db, row, now) : null, runs: plan > 0, open: await trusted(db, member.userId), paper: await billPaper(db, row) };
    });
    const way = bill.state === 'NEW' ? await this.settings.wayFor(member) : null;
    return {
      ...viewOf(bill),
      starts: starts && starts.getTime() > Date.now() ? starts.toISOString() : null,
      runs,
      trusted: open,
      pay: way && (way.provider === bill.provider || bill.gatewayRef) ? await placeOf(way, bill) : null,
      paper,
    };
  }

  /** The page of the company where he pays this bill (Phase 11.6). */
  async page(member: AuthMember, id: string): Promise<{ url: string }> {
    const way = await this.settings.wayFor(member);
    const bill = await this.database.run(SYSTEM, async (db) => {
      const row = await his(db, member, id);
      if (row.state === 'NEW' && (await waitingOf(db, member.userId))) throw refusePayment('PAY_WAITS', HttpStatus.CONFLICT);
      return row;
    });
    if (bill.state !== 'NEW' || bill.provider === 'UPI') throw refusePayment('BILL_CLOSED', HttpStatus.CONFLICT);
    if (!bill.gatewayRef && (way?.provider !== bill.provider || way.mode !== bill.mode)) throw refusePayment('PAY_SOON', HttpStatus.CONFLICT);
    return { url: await this.company.pageOf(bill) };
  }
  /** Back from there, or waiting: the company is asked. */
  async look(member: AuthMember, id: string): Promise<void> {
    await this.company.lookAgain(await this.database.run(SYSTEM, (db) => his(db, member, id)));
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
        if (!OPEN.includes(bill.state as BillState) || bill.provider !== 'UPI') throw refusePayment('BILL_CLOSED', HttpStatus.CONFLICT);
        const upi = way && 'upi' in way ? way.upi : null;
        if (!upi && bill.state === 'NEW') throw refusePayment('PAY_SOON', HttpStatus.CONFLICT);
        if (bill.state === 'NEW' && (await waitingOf(db, member.userId))) throw refusePayment('PAY_WAITS', HttpStatus.CONFLICT);
        // Looked at before and not found: the same number does not open a plan again.
        if ((await db.payment.count({ where: { userId: member.userId, transactionId: utr } })) > 0) throw refusePayment('UTR_USED', HttpStatus.CONFLICT);
        const now = new Date();
        const user = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { status: true } });
        const wasDemo = user.status === 'DEMO' || user.status === 'DEMO_EXPIRED';
        await db.payment.update({ where: { id }, data: { transactionId: utr, ...(bill.state === 'NEW' ? { state: 'WAITING', sentAt: now, payTo: upi?.id, wasDemo } : {}) } });
        await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'payment.sent', entityType: 'payment', entityId: id, details: { bill: bill.number } });
        if (bill.state === 'NEW') await runForADay(db, bill, now);
      })
      .catch((error: unknown) => {
        // Somebody else sent the same number, also in the same second: the database lets in only one.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw refusePayment('UTR_USED', HttpStatus.CONFLICT);
        throw error;
      });
    // The account may be open now, and the page of the plan says something else.
    this.live.tell(member.userId, 'account');
    this.live.tell(member.userId, 'payments');
    await tellPaymentTeam(this.database, this.live);
  }

  /** A picture of the payment, only if he likes: it helps when the number is not found. A new one takes the place of the old one. */
  async addPhoto(member: AuthMember, id: string, body: Sent): Promise<void> {
    const mayAdd = (db: Db) => his(db, member, id).then((bill) => {
      if (!OPEN.includes(bill.state as BillState) || bill.provider !== 'UPI') throw refusePayment('BILL_CLOSED', HttpStatus.CONFLICT);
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
          await switchOff(db, id, new Date());
          await writeAudit(db, { actorUserId: null, actorRole: null, action: 'payment.overdue', entityType: 'payment', entityId: id });
        }
        return count === 1;
      });
      if (done) told.push(userId);
    }
    if (told.length > 0) await tellPaymentTeam(this.database, this.live);
    return told;
  }
}

const waitingOf = (db: Db, userId: string) => db.payment.findFirst({ where: { userId, kind: 'PLAN', state: 'WAITING' }, orderBy: { id: 'desc' } });
async function his(db: Db, member: AuthMember, id: string): Promise<Bill> {
  const bill = await db.payment.findFirst({ where: { id, userId: member.userId, kind: 'PLAN' } });
  if (!bill) throw refusePayment('BILL_NOT_FOUND', HttpStatus.NOT_FOUND);
  return bill;
}
async function placeOf(way: PayWay, bill: Bill): Promise<MyBillFull['pay']> {
  if (bill.provider !== 'UPI') return { company: bill.provider, started: bill.gatewayRef !== null };
  if (!('upi' in way)) return null;
  const link = upiLink({ ...way.upi, paise: bill.amountPaise, note: `Aangan ${bill.number}` });
  return { ...way.upi, link, qr: await qrOf(link) };
}
function viewOf(row: Bill): MyBill {
  return {
    ...paidLine(row),
    state: row.state as BillState,
    transactionId: row.transactionId,
    sentAt: row.sentAt?.toISOString() ?? null,
    until: row.state === 'WAITING' && row.sentAt ? new Date(row.sentAt.getTime() + PROVISIONAL_MS).toISOString() : null,
    photo: row.photoId !== null,
    reason: row.reason,
  };
}
