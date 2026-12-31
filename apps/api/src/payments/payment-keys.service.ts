import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type GatewayKeys, gatewayKeyProblems, type PaymentGateway, type PaymentMode } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { refusePayment } from './payment.errors.js';
import { PAYMENT_ADAPTERS, type PaymentAdapter, PaymentError } from './payment.types.js';

/** What the screen knows of the keys of one company: that they are there, never what they are. */
export interface KeysLook {
  provider: PaymentGateway;
  mode: PaymentMode;
  /** "rzp_live_8Hk2••••Qa". */
  hint: string;
  savedAt: string;
  /** The Rs 1 test payment went through: now it can be chosen. */
  tested: boolean;
}

/** The first letters say which one it is, the last two that it is the right one; what is between stays here. */
const hintOf = (id: string): string => `${id.slice(0, Math.min(13, Math.floor(id.length / 2)))}••••${id.slice(-2)}`;

/** The keys of Razorpay and Cashfree (V5-17: "keys encrypted, **** dikhen"): written once, read only by the server when it talks to the company. */
@Injectable()
export class PaymentKeysService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    @Inject(PAYMENT_ADAPTERS) private readonly adapters: PaymentAdapter[],
  ) {}

  async looks(): Promise<KeysLook[]> {
    const rows = await this.database.run({ kind: 'system', reason: 'which payment keys are set' }, (db) =>
      db.paymentKey.findMany({ select: { provider: true, mode: true, hint: true, savedAt: true, testedAt: true }, orderBy: [{ provider: 'desc' }, { mode: 'desc' }] }),
    );
    return rows.map(({ provider, mode, hint, savedAt, testedAt }) => ({ provider: provider as PaymentGateway, mode: mode as PaymentMode, hint, savedAt: savedAt.toISOString(), tested: testedAt !== null }));
  }

  /** Only for the server itself when it talks to the company; null = none are kept. */
  async read(provider: PaymentGateway, mode: PaymentMode): Promise<GatewayKeys | null> {
    const row = await this.database.run({ kind: 'system', reason: 'talk to a payment company' }, (db) => db.paymentKey.findUnique({ where: { provider_mode: { provider, mode } } }));
    if (!row) return null;
    const open = (name: string, sealed: string) => decryptText(this.config.hashSecret, `payment-${provider}-${mode}-${name}`, sealed);
    const [id, secret, webhook] = [open('id', row.keySealed), open('secret', row.secretSealed), row.webhookSealed && open('webhook', row.webhookSealed)];
    return id && secret ? { id, secret, ...(webhook && { webhook }) } : null;
  }

  /** The company is asked first: wrong keys are never kept. New keys need a test payment of their own. */
  async save(admin: AuthMember, provider: PaymentGateway, mode: PaymentMode, keys: GatewayKeys): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    if (gatewayKeyProblems(provider, mode, keys).length > 0) throw refusePayment('PAYMENT_KEYS_WRONG');
    try {
      await this.adapters.find((a) => a.id === provider)!.check(mode, keys);
    } catch (error) {
      if (!(error instanceof PaymentError)) throw error;
      throw error.problem === 'keys' ? refusePayment('PAYMENT_KEYS_REFUSED') : refusePayment('PAYMENT_COMPANY_DOWN', HttpStatus.SERVICE_UNAVAILABLE);
    }
    const seal = (name: string, value: string) => encryptText(this.config.hashSecret, `payment-${provider}-${mode}-${name}`, value);
    const hint = hintOf(keys.id);
    const row = { keySealed: seal('id', keys.id), secretSealed: seal('secret', keys.secret), webhookSealed: provider === 'RAZORPAY' ? seal('webhook', keys.webhook!) : null, hint, testedAt: null, testRef: null, testAt: null, savedBy: admin.userId, savedAt: new Date() };
    await this.database.run({ kind: 'system', reason: 'payment keys saved' }, async (db) => {
      await db.paymentKey.upsert({ where: { provider_mode: { provider, mode } }, create: { provider, mode, ...row }, update: row });
      await writeAudit(db, { actorUserId: admin.userId, actorRole: 'SUPER_ADMIN', action: 'payment.keys.change', entityType: 'payment_keys', entityId: `${provider}.${mode}`, details: { to: `${provider}.${mode}`, hint } });
    });
  }
}
