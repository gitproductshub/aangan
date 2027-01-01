import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { type GatewayKeys, PAYMENT_MODES, type PaymentGateway, type PaymentMode } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { websiteOrigin } from '../auth/lock-link.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { decryptText, keyedHash } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { LiveEvents } from '../live/live-events.js';
import { PaymentKeysService } from './payment-keys.service.js';
import { refusePayment } from './payment.errors.js';
import { type GatewayMessage, PAYMENT_ADAPTERS, type PaymentAdapter, PaymentError, type PayPageState } from './payment.types.js';
import { alone, type Bill, runForAll } from './plan-of-bill.js';

const SYSTEM: DbActor = { kind: 'system', reason: 'payment through a company' };
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** So long a member can pay on the page of one bill. */
const PAGE_MS = DAY;
const TEST_MS = HOUR;
const TEST_PAISE = 100;
/** The page of the member asks every few seconds: the company is not asked more often than that. */
const REST_MS = 3_000;
const AT_ONCE = 50;
const REMEMBER = 30 * DAY;

/**
 * Paying through Razorpay or Cashfree (V5-17, V5-24 "Payment"; Phase 11.6). Whoever speaks first, the browser that comes back, the message of the company or our own
 * clock: what counts is only what the company answers when it is asked with our keys. So nobody can say "paid" for it, a message heard twice does nothing twice, and a
 * lost one is no harm. What is bought begins once: the row, and in the database the payment ID.
 */
@Injectable()
export class CompanyPayService {
  private readonly logger = new Logger('Payments');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly keys: PaymentKeysService,
    private readonly twoFactor: TwoFactorService,
    private readonly live: LiveEvents,
    @Inject(PAYMENT_ADAPTERS) private readonly adapters: PaymentAdapter[],
  ) {}

  /** The page of the company for this bill: always the same one. */
  async pageOf(bill: Bill): Promise<string> {
    if (bill.gatewayUrl) return bill.gatewayUrl;
    const until = new Date(Date.now() + PAGE_MS);
    const page = await this.openPage(bill.provider as PaymentGateway, bill.mode as PaymentMode, {
      key: bill.id,
      paise: bill.amountPaise,
      text: `Aangan ${bill.number}`,
      userId: bill.userId,
      back: `/app/plan/${bill.id}?back=1`,
      until,
    });
    const { count } = await this.database.run(SYSTEM, (db) =>
      db.payment.updateMany({ where: { id: bill.id, state: 'NEW', gatewayRef: null }, data: { gatewayRef: page.ref, gatewayUrl: page.url, gatewayAt: new Date() } }),
    );
    // Two taps at once got the same page. Closed meanwhile: nobody pays there.
    if (count === 0) {
      const now = await this.database.run(SYSTEM, (db) => db.payment.findUniqueOrThrow({ where: { id: bill.id } }));
      if (now.state !== 'NEW') throw refusePayment('BILL_CLOSED', HttpStatus.CONFLICT);
    }
    return page.url;
  }

  /** Before another bill takes its place: nobody can pay on the page of this one any more. true = it is paid already. */
  async shut(bill: Bill): Promise<boolean> {
    if (!bill.gatewayRef || bill.state !== 'NEW') return bill.state === 'PAID';
    const { provider, mode, gatewayRef } = bill;
    await this.ask(provider, mode, (adapter, keys) => adapter.close(mode as PaymentMode, keys, gatewayRef)).catch(refuseDown);
    return (await this.look(bill).catch(refuseDown)) === 'paid';
  }

  /** The member is back from the page of the company, or waits in front of ours. */
  async lookAgain(bill: Bill): Promise<void> {
    if (!bill.gatewayRef || bill.state === 'PAID' || (bill.lookedAt && Date.now() - bill.lookedAt.getTime() < REST_MS)) return;
    await this.look(bill).catch((error: unknown) => this.quiet(error));
  }

  /** Asks the company how this bill stands, and does what follows from it. */
  private async look(bill: Bill): Promise<PayPageState['state']> {
    const { provider, mode, gatewayRef } = bill;
    await this.database.run(SYSTEM, (db) => db.payment.updateMany({ where: { id: bill.id, state: { in: ['NEW', 'CANCELLED'] } }, data: { lookedAt: new Date() } }));
    const found = await this.ask(provider, mode, (adapter, keys) => adapter.look(mode as PaymentMode, keys, gatewayRef!));
    if (found.state === 'over') await this.database.run(SYSTEM, (db) => db.payment.updateMany({ where: { id: bill.id, state: 'NEW' }, data: { state: 'CANCELLED' } }));
    if (found.state !== 'paid') return found.state;
    if (found.paise !== bill.amountPaise) {
      // The page takes only the whole amount, so this never happens; if it does, a person has to look.
      this.logger.error(`${provider} says another amount for ${bill.number} than the bill`);
      return 'open';
    }
    await this.paid(bill, found.transactionId);
    return 'paid';
  }

  /** The money is there: what he bought runs for all its days. Once, however often and by whom it is said. */
  private async paid(bill: Bill, transactionId: string): Promise<void> {
    const did = await this.database.run(SYSTEM, async (db) => {
      await alone(db, bill.userId);
      const row = await db.payment.findUniqueOrThrow({ where: { id: bill.id } });
      if (row.state === 'PAID') return null;
      const now = new Date();
      const paid = await db.payment.update({ where: { id: bill.id }, data: { state: 'PAID', transactionId, sentAt: now, decidedAt: now } });
      await runForAll(db, paid, now);
      await writeAudit(db, { actorUserId: null, actorRole: null, action: 'payment.company', entityType: 'user', entityId: paid.userId, details: { bill: paid.number, to: `${paid.provider}.${paid.mode}` } });
      return paid.userId;
    });
    if (!did) return;
    this.live.tell(did, 'account');
    this.live.tell(did, 'payments');
  }

  /**
   * A message of the company. Only a rightly signed one is heard, and each only once. It says which page to look at, nothing more; the company is asked after the answer,
   * because it waits only a few seconds for one. Goes that wrong, the clock asks again.
   */
  async heard(provider: PaymentGateway, message: GatewayMessage): Promise<void> {
    const adapter = this.adapterOf(provider);
    for (const mode of PAYMENT_MODES) {
      const keys = await this.keys.read(provider, mode);
      const signature = keys && adapter.signed(keys, message, Date.now());
      if (!signature) continue;
      const hash = keyedHash(this.config.hashSecret, `payment-message-${provider}`, signature);
      const { count } = await this.database.run(SYSTEM, (db) => db.paymentMessage.createMany({ data: [{ signatureHash: hash, provider }], skipDuplicates: true }));
      let ref: string | null = null;
      try {
        ref = adapter.about(JSON.parse(message.raw.toString('utf8')));
      } catch {
        // Signed, but not for us.
      }
      if (count === 1 && ref) void this.aboutPage(provider, mode, ref).catch((error: unknown) => this.quiet(error));
      return;
    }
    throw refusePayment('PAY_NOT_SIGNED', HttpStatus.UNAUTHORIZED);
  }
  private async aboutPage(provider: PaymentGateway, mode: PaymentMode, ref: string): Promise<void> {
    const bill = await this.database.run(SYSTEM, (db) => db.payment.findFirst({ where: { provider, mode, gatewayRef: ref } }));
    if (bill) {
      if (bill.state !== 'PAID') await this.look(bill);
    } else await this.lookAtTest(provider, mode, ref);
  }

  /**
   * Every minute: the pages that are open. Often in the first hour, then every ten minutes; one that was closed is asked about four times a day for three more days, should
   * a payment have been on its way.
   */
  async due(now = new Date()): Promise<void> {
    const ago = (ms: number) => new Date(now.getTime() - ms);
    const rested = (ms: number) => ({ OR: [{ lookedAt: null }, { lookedAt: { lt: ago(ms) } }] });
    const bills = await this.database.run(SYSTEM, (db) =>
      db.payment.findMany({
        where: {
          OR: [
            { state: 'NEW', gatewayAt: { gte: ago(HOUR) }, ...rested(MINUTE / 2) },
            { state: 'NEW', gatewayAt: { lt: ago(HOUR) }, ...rested(10 * MINUTE) },
            { state: 'CANCELLED', gatewayAt: { gte: ago(3 * DAY) }, ...rested(6 * HOUR) },
          ],
        },
        orderBy: { lookedAt: { sort: 'asc', nulls: 'first' } },
        take: AT_ONCE,
      }),
    );
    for (const bill of bills) await this.look(bill).catch((error: unknown) => this.quiet(error));
    const tests = await this.database.run(SYSTEM, async (db) => {
      await db.paymentMessage.deleteMany({ where: { receivedAt: { lt: ago(REMEMBER) } } });
      return db.paymentKey.findMany({ where: { testedAt: null, testRef: { not: null }, testAt: { gte: ago(TEST_MS + 10 * MINUTE) } }, select: { provider: true, mode: true, testRef: true } });
    });
    for (const { provider, mode, testRef } of tests) await this.lookAtTest(provider as PaymentGateway, mode as PaymentMode, testRef!).catch((error: unknown) => this.quiet(error));
  }

  /** "Rs 1 test payment" (V5-17, locked screen): Super Admin pays one rupee himself. Only then the company can be chosen. */
  async startTest(admin: AuthMember, provider: PaymentGateway, mode: PaymentMode): Promise<{ url: string }> {
    await this.twoFactor.requireFresh(admin);
    if (!(await this.keys.read(provider, mode))) throw refusePayment('PAYMENT_KEYS_WRONG', HttpStatus.CONFLICT);
    const { ref, url } = await this.openPage(provider, mode, {
      key: `test-${randomUUID().replaceAll('-', '')}`,
      paise: TEST_PAISE,
      text: 'Aangan test',
      userId: admin.userId,
      back: `/app/settings/payment?tested=${provider}.${mode}`,
      until: new Date(Date.now() + TEST_MS),
    });
    await this.database.run(SYSTEM, (db) => db.paymentKey.update({ where: { provider_mode: { provider, mode } }, data: { testRef: ref, testAt: new Date() } }));
    return { url };
  }
  /** He is back from the page of the company. */
  async testDone(provider: PaymentGateway, mode: PaymentMode): Promise<{ tested: boolean }> {
    const read = () => this.database.run(SYSTEM, (db) => db.paymentKey.findUnique({ where: { provider_mode: { provider, mode } }, select: { testRef: true, testedAt: true } }));
    const row = await read();
    if (row?.testRef && !row.testedAt) await this.lookAtTest(provider, mode, row.testRef).catch(refuseDown);
    return { tested: !!(await read())?.testedAt };
  }
  private async lookAtTest(provider: PaymentGateway, mode: PaymentMode, ref: string): Promise<void> {
    const where = { provider, mode, testRef: ref, testedAt: null };
    if ((await this.database.run(SYSTEM, (db) => db.paymentKey.count({ where }))) === 0) return;
    const found = await this.ask(provider, mode, (adapter, keys) => adapter.look(mode, keys, ref));
    if (found.state !== 'paid' || found.paise !== TEST_PAISE) return;
    // Other keys were saved meanwhile: they need a test of their own, so nothing is found here any more.
    await this.database.run(SYSTEM, async (db) => {
      const { count } = await db.paymentKey.updateMany({ where, data: { testedAt: new Date() } });
      if (count === 1) await writeAudit(db, { actorUserId: null, actorRole: null, action: 'payment.keys.tested', entityType: 'payment_keys', entityId: `${provider}.${mode}`, details: { to: `${provider}.${mode}` } });
    });
  }

  private async openPage(provider: PaymentGateway, mode: PaymentMode, page: { key: string; paise: number; text: string; userId: string; back: string; until: Date }) {
    const { key, paise, text, until } = page;
    const user = await this.database.run(SYSTEM, (db) => db.user.findUniqueOrThrow({ where: { id: page.userId }, select: { fullName: true, phoneEncrypted: true } }));
    // Test accounts and Super Admin may have no number: then the one of Aangan itself.
    const phone = (user.phoneEncrypted && decryptText(this.config.hashSecret, 'phone', user.phoneEncrypted)) || this.config.support.phone || '';
    const home = websiteOrigin(this.config);
    return this.ask(provider, mode, (adapter, keys) =>
      adapter.open(mode, keys, { key, paise, text, until, name: user.fullName, phone: phone.slice(-10), backTo: `${home}${page.back}`, messagesTo: `${home}/api/v1/payment-messages/${provider.toLowerCase()}` }),
    ).catch(refuseDown);
  }
  private async ask<T>(provider: string, mode: string, work: (adapter: PaymentAdapter, keys: GatewayKeys) => Promise<T>): Promise<T> {
    const keys = await this.keys.read(provider as PaymentGateway, mode as PaymentMode);
    if (!keys) throw new PaymentError('keys', `no keys of ${provider}`);
    return work(this.adapterOf(provider), keys);
  }
  private adapterOf(provider: string): PaymentAdapter {
    return this.adapters.find((a) => a.id === provider)!;
  }
  /** The company does not answer now: the clock asks again. Its words name the company and the status, never a key or a member. */
  private quiet(error: unknown): void {
    this.logger.warn(error instanceof PaymentError ? error.message : 'a payment of a company could not be looked at');
  }
}

/** For a person who waits in front of the screen. */
function refuseDown(error: unknown): never {
  throw error instanceof PaymentError ? refusePayment('PAYMENT_COMPANY_DOWN', HttpStatus.SERVICE_UNAVAILABLE) : error;
}
