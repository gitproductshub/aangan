import type { PaymentGateway, PaymentMode, PaymentProvider, PlanTerms, UpiId } from '@aangan/validation';
import type { BillPaper, PaidLine } from '../_plan/pay-types';
import type { MemberRole } from './member-types';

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
/** One payment of a member that Super Admin looks at (apps/api/src/payments/payment-check.service.ts). */
export interface CheckRow {
  id: string;
  number: string;
  state: 'WAITING' | 'EXPIRED' | 'PAID' | 'REFUSED';
  member: { id: string; fullName: string; role: MemberRole };
  /** null = a plan; else which paid place (Phase 11.9). */
  what: PaidLine['what'];
  name: PlanTerms['name'];
  days: number | null;
  paise: number;
  utr: string;
  sentAt: string;
  /** It runs until then without a look at the money. */
  until: string | null;
  photo: boolean;
}
/** One line of the list of all payments (apps/api/src/payments/payment-list.service.ts). */
export const PAY_SHOWS = ['ALL', 'WAITING', 'PAID', 'REFUSED', 'UNPAID'] as const;
export type PayShow = (typeof PAY_SHOWS)[number];
export interface PaymentLine extends PaidLine {
  member: { id: string; fullName: string; firm: string | null; role: MemberRole };
  transactionId: string | null;
}
export interface PaymentNumbers extends Record<Exclude<PayShow, 'ALL'>, number> {
  total: number;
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
/** Names of companies are the same in every language. */
export const COMPANY = { UPI: 'UPI (QR)', RAZORPAY: 'Razorpay', CASHFREE: 'Cashfree' } as const;
