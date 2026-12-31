import type { PaymentGateway, PaymentMode, PaymentProvider, UpiId } from '@aangan/validation';

export interface PayMethod {
  provider: PaymentProvider;
  mode: PaymentMode;
}
/** Of the keys only that they are there: "rzp_live_8Hk2••••Qa". */
interface KeysLook {
  provider: PaymentGateway;
  mode: PaymentMode;
  hint: string;
  savedAt: string;
  tested: boolean;
}
export interface PaymentSettings {
  method: PayMethod;
  upi: UpiId;
  /** Only the sample ID stands there: no real member is asked to pay. */
  sample: boolean;
  keys: KeysLook[];
  defaults: { method: PayMethod; upi: UpiId };
  example: { name: Record<'en' | 'hi' | 'gu', string>; price: number; days: number };
}
/** Names of companies are the same in every language. */
export const COMPANY = { UPI: 'UPI (QR)', RAZORPAY: 'Razorpay', CASHFREE: 'Cashfree' } as const;
