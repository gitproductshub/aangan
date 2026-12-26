import type { DealFeeKind, DealKind, DealStage } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import { fill, type Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { priceText, rupees } from '../../../lib/money';
import { whatOf } from '../_enquiry/enquiry-types';
import type { OpenLine } from '../_find/find-types';

/** Answers of GET /broker/deals (apps/api/src/broker/deals.service.ts). */
export interface DealLine {
  id: string;
  kind: DealKind;
  name: string;
  property: OpenLine | null;
  place: string | null;
  amount: number | null;
  feeTotal: number | null;
  received: number;
  stage: DealStage;
  stageAt: string;
}
export interface DealFull extends DealLine {
  customerId: string | null;
  feeKind: DealFeeKind | null;
  fee: number | null;
  note: string | null;
  at: string;
  payments: { id: string; amount: number; day: string }[];
}
export interface DealSummary {
  stages: Record<DealStage, { n: number; amount: number }>;
  running: number;
  due: { n: number; amount: number };
  month: number;
  year: number;
  yearFrom: string;
}
/** The commission as he says it: 1 %, one month's rent, or an amount. */
export interface FeeDraft {
  feeKind: DealFeeKind;
  fee: number | null;
}

export const stageTone = (stage: DealStage): BadgeTone => (stage === 'DONE' ? 'ok' : stage === 'LOST' ? 'off' : stage === 'TOKEN' || stage === 'PAPERS' ? 'warn' : 'info');
/** The property, or the place in his own words. */
export const placeText = (d: DealLine, messages: Messages, locale: Locale): string | null => (d.property ? whatOf(d.property, messages, locale) : d.place);
/** "₹45 lakh", on rent "₹14,000 a month". */
export const amountText = (kind: DealKind, amount: number, messages: Messages): string => (kind === 'RENT' ? fill(messages.deal.month, { m: rupees(amount) }) : priceText(amount, messages.money));
/** So long it stands at this stage: "today", "5 days". */
export function daysText(iso: string, t: Messages['deal']): string {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return days < 1 ? t.today : days === 1 ? t.dayOne : fill(t.days, { n: days });
}

export function dealWrong(code: string | undefined, t: Messages['deal']['wrong']): string {
  switch (code) {
    case 'DEAL_GONE':
      return t.GONE;
    case 'CUSTOMER_GONE':
      return t.CUSTOMER;
    case 'LISTING_GONE':
      return t.PROPERTY;
    case 'DEAL_FEE_WRONG':
      return t.FEE;
    default:
      return t.FAIL;
  }
}
