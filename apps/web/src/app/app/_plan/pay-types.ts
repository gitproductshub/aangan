import type { PaidPlace, PaymentGateway, PaymentProvider, PlanTerms, PlanTier } from '@aangan/validation';
import type { Messages } from '../../../i18n/en';
import type { Locale } from '../../../i18n/config';
import { dateText, timeText } from '../../../lib/date';
import type { BadgeTone } from '../../../components/Chip';
import { days, type MemberRole } from '../_admin/member-types';

type BillState = 'NEW' | 'WAITING' | 'PAID' | 'REFUSED' | 'EXPIRED' | 'CANCELLED';
/** What every payment says about itself (apps/api/src/payments/bill-paper.ts). */
export interface PaidLine {
  id: string;
  number: string;
  state: BillState;
  provider: PaymentProvider;
  /** Of a plan; null = a paid place (Phase 11.9), then `what` says which. */
  tier: PlanTier | null;
  what: PaidPlace | null;
  /** Of the plan, or of the property, the shop, the ad. */
  name: PlanTerms['name'];
  /** null = an event: until it is over. */
  days: number | null;
  paise: number;
  at: string;
  paidAt: string | null;
}
/** The bill itself, once the money is there. */
export interface BillPaper extends PaidLine {
  transactionId: string;
  /** As he was called that day. */
  payer: string;
  firm: string | null;
  role: MemberRole;
  from: string | null;
  to: string | null;
}
/** One bill of the member (apps/api/src/payments/bills.service.ts). */
interface MyBill extends PaidLine {
  transactionId: string | null;
  sentAt: string | null;
  /** The 24 hours before the payment was looked at. */
  until: string | null;
  photo: boolean;
  reason: string | null;
}
export interface MyBillFull extends MyBill {
  /** Sold, hidden or full meanwhile: nobody shall pay for it any more. */
  gone: boolean;
  /** null = it starts now. */
  starts: string | null;
  /** The plan of this payment is on now. */
  runs: boolean;
  /** false = too many of his payments were not found: the plan starts only when this one is. */
  trusted: boolean;
  /** By UPI, or on the page of a company. null = payment is not open for him now. */
  pay: { id: string; name: string; link: string; qr: string } | { company: PaymentGateway; started: boolean } | null;
  paper: BillPaper | null;
}
/** Answer of GET /my-bills/now. */
export interface PayNow {
  open: boolean;
  waiting: MyBill | null;
}

export const BILL_TONE: Record<BillState, BadgeTone> = { NEW: 'off', WAITING: 'warn', EXPIRED: 'warn', PAID: 'ok', REFUSED: 'bad', CANCELLED: 'off' };
export const momentText = (iso: string): string => `${dateText(iso)}, ${timeText(iso)}`;
/** What was bought: "Premium", "Featured property: 3 BHK Flat, Mu Road". */
export const boughtText = (m: Messages, { what, name }: Pick<PaidLine, 'what' | 'name'>, locale: Locale): string => (what ? `${m.promote.names[what]}: ${name[locale]}` : name[locale]);
/** "1 month", "45 days", "until it is over". */
export const longText = (t: Messages['pay'], n: number | null, locale: Locale): string => (n === null ? t.tillOver : n === 30 ? t.oneMonth : days(n, locale));
export const payWrong = (t: Messages['pay'], code: string | undefined): string => (Object.hasOwn(t.err, code ?? '') ? t.err[code as keyof typeof t.err] : t.fail);
