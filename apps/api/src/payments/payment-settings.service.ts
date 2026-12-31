import { Injectable } from '@nestjs/common';
import { isSampleUpi, isUpiId, isUpiName, PAYMENT_MODES, PAYMENT_PROVIDERS, type PaymentGateway, type PaymentMode, type PaymentProvider, SAMPLE_UPI, type UpiId, upiLink } from '@aangan/validation';
import QRCode from 'qrcode';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PlansService } from '../plans/plans.service.js';
import { type SuperAdminChange, SuperAdminSetting } from '../settings/provider-setting.js';
import { type KeysLook, PaymentKeysService } from './payment-keys.service.js';
import { refusePayment } from './payment.errors.js';
import type { PayMethod } from './payment.types.js';

type Stored<T> = T & Prisma.InputJsonObject;
/** How Aangan comes: UPI, with an ID that is only a sample. */
export const PAYMENT_DEFAULTS: { method: PayMethod; upi: UpiId } = { method: { provider: 'UPI', mode: 'LIVE' }, upi: { ...SAMPLE_UPI } };

export interface PaymentSettings {
  method: PayMethod;
  upi: UpiId;
  /** The sample ID still stands there: no real member is asked to pay. */
  sample: boolean;
  keys: KeysLook[];
  defaults: typeof PAYMENT_DEFAULTS;
  /** What a member would pay, for the picture beside it: a real plan of today. */
  example: { name: Record<'en' | 'hi' | 'gu', string>; price: number; days: number };
}

function readMethod(stored: unknown): Stored<PayMethod> | null {
  const { provider, mode } = (stored ?? {}) as Partial<PayMethod>;
  if (!PAYMENT_PROVIDERS.includes(provider as PaymentProvider) || !PAYMENT_MODES.includes(mode as PaymentMode)) return null;
  return { provider: provider!, mode: provider === 'UPI' ? 'LIVE' : mode! };
}
function readUpi(stored: unknown): Stored<UpiId> | null {
  const { id, name } = (stored ?? {}) as Partial<UpiId>;
  return isUpiId(id) && isUpiName(name) ? { id, name } : null;
}

/** What a member pays with now. */
export type PayWay = { provider: 'UPI'; mode: 'LIVE'; upi: UpiId } | { provider: PaymentGateway; mode: PaymentMode };

/** Settings > Payment (V5-17): which way the money comes, and to which UPI ID. The keys of the companies have a service of their own. */
@Injectable()
export class PaymentSettingsService {
  private readonly chosen: SuperAdminSetting<Stored<PayMethod>>;
  private readonly own: SuperAdminSetting<Stored<UpiId>>;

  constructor(
    database: DatabaseService,
    private readonly keys: PaymentKeysService,
    private readonly plans: PlansService,
    private readonly twoFactor: TwoFactorService,
  ) {
    this.chosen = new SuperAdminSetting(database, 'payment.method', readMethod, 'payment.method.change');
    this.own = new SuperAdminSetting(database, 'payment.upi', readUpi, 'payment.upi.change');
  }

  async method(): Promise<PayMethod> {
    return (await this.chosen.read()) ?? PAYMENT_DEFAULTS.method;
  }
  async upi(): Promise<UpiId> {
    return (await this.own.read()) ?? PAYMENT_DEFAULTS.upi;
  }

  /**
   * How this member can pay now; null = "Payment starts soon". The sample ID takes no money: only a test account goes through it, so that everything
   * can be tried before (DECISIONS.md "Part 11 Payment", rule 10).
   */
  async wayFor(member: Pick<AuthMember, 'test' | 'house' | 'status'>): Promise<PayWay | null> {
    const [method, upi] = await Promise.all([this.method(), this.upi()]);
    const open = member.status === 'ACTIVE' || member.status === 'DEMO' || member.status === 'DEMO_EXPIRED';
    if (!open || member.house) return null;
    const byUpi: PayWay = { provider: 'UPI', mode: 'LIVE', upi };
    if (method.provider === 'UPI') return member.test || !isSampleUpi(upi.id) ? byUpi : null;
    // Test and Live never meet: test money opens nothing for a real member, and a test account never pays with real money. Without test keys it goes through UPI, where
    // no money moves until somebody sends it.
    const mode: PaymentMode = member.test ? 'TEST' : 'LIVE';
    const tested = (await this.keys.looks()).some((k) => k.provider === method.provider && k.mode === mode && k.tested);
    if (member.test) return tested ? { provider: method.provider, mode } : byUpi;
    return tested && method.mode === 'LIVE' ? { provider: method.provider, mode } : null;
  }

  async all(): Promise<PaymentSettings> {
    const [method, upi, keys, { name, price, days }] = await Promise.all([this.method(), this.upi(), this.keys.looks(), this.plans.one('BROKER', 'BASIC')]);
    return { method, upi, sample: isSampleUpi(upi.id), keys, defaults: PAYMENT_DEFAULTS, example: { name, price, days } };
  }

  /** The QR code a member would get with this ID, before it is saved. */
  async qr(upi: UpiId): Promise<{ svg: string }> {
    const right = readUpi(upi);
    if (!right) throw refusePayment('UPI_WRONG');
    const { price } = await this.plans.one('BROKER', 'BASIC');
    return { svg: await qrOf(upiLink({ ...right, paise: price * 100, note: 'Aangan INV-1024' })) };
  }

  /** Counts for new payments; what was paid or is on its way stays as it is. */
  async change(admin: AuthMember, wanted: { method?: PayMethod; upi?: UpiId }, reason?: string): Promise<void> {
    const by: SuperAdminChange = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const [method, upi] = await Promise.all([this.method(), this.upi()]);
    const nextUpi = wanted.upi ? readUpi(wanted.upi) : upi;
    const nextMethod = wanted.method ? readMethod(wanted.method) : method;
    if (!nextUpi || !nextMethod) throw refusePayment('UPI_WRONG');
    const other = nextMethod.provider !== method.provider || nextMethod.mode !== method.mode;
    if (other && nextMethod.provider !== 'UPI') {
      const keys = (await this.keys.looks()).find((k) => k.provider === nextMethod.provider && k.mode === nextMethod.mode);
      if (!keys?.tested) throw refusePayment('PAYMENT_NOT_TESTED');
    }
    if (nextUpi.id !== upi.id || nextUpi.name !== upi.name) await this.own.change(by, nextUpi as Stored<UpiId>, upi as Stored<UpiId>);
    if (other) await this.chosen.change(by, nextMethod as Stored<PayMethod>, method as Stored<PayMethod>);
  }
}

export const qrOf = (link: string): Promise<string> => QRCode.toString(link, { type: 'svg', margin: 1, width: 190, errorCorrectionLevel: 'M' });
