import type { PaymentGateway, PaymentProvider, PlanTerms, PlanTier } from '@aangan/validation';
import type { Messages } from '../../../i18n/en';
import type { Locale } from '../../../i18n/config';
import { dateText, timeText } from '../../../lib/date';
import { days } from '../_admin/member-types';

type BillState = 'NEW' | 'WAITING' | 'PAID' | 'REFUSED' | 'EXPIRED' | 'CANCELLED';
/** One bill of the member (apps/api/src/payments/bills.service.ts). */
interface MyBill {
  id: string;
  number: string;
  state: BillState;
  provider: PaymentProvider;
  tier: PlanTier;
  name: PlanTerms['name'];
  days: number;
  paise: number;
  at: string;
  transactionId: string | null;
  sentAt: string | null;
  /** The 24 hours before the payment was looked at. */
  until: string | null;
  photo: boolean;
  reason: string | null;
}
export interface MyBillFull extends MyBill {
  /** null = the plan starts now. */
  starts: string | null;
  /** The plan of this payment is on now. */
  runs: boolean;
  /** false = too many of his payments were not found: the plan starts only when this one is. */
  trusted: boolean;
  /** By UPI, or on the page of a company. null = payment is not open for him now. */
  pay: { id: string; name: string; link: string; qr: string } | { company: PaymentGateway; started: boolean } | null;
}
/** Answer of GET /my-bills/now. */
export interface PayNow {
  open: boolean;
  waiting: MyBill | null;
}

export const momentText = (iso: string): string => `${dateText(iso)}, ${timeText(iso)}`;
/** "1 month", "45 days". */
export const longText = (t: Messages['pay'], n: number, locale: Locale): string => (n === 30 ? t.oneMonth : days(n, locale));
export const payWrong = (t: Messages['pay'], code: string | undefined): string => (Object.hasOwn(t.err, code ?? '') ? t.err[code as keyof typeof t.err] : t.fail);
