import { type CustomerVisitState, type EnquiryState, type ListingPurpose, SEARCH_BHK } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import { fill, type Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { dayDate, indiaTime, todayDay } from '../../../lib/date';
import { priceText, rupees } from '../../../lib/money';
import type { AgreementState } from '../_agreement/agreement-types';
import type { DiaryNote } from '../_diary/diary-types';
import type { OpenLine } from '../_find/find-types';
import { type Entry, nameIn } from '../_property/property-types';

/** Answers of GET /broker/customers (apps/api/src/broker/customers.service.ts). */
export interface CustomerInput {
  name: string;
  phone: string | null;
  purpose: ListingPurpose;
  typeId: string | null;
  areaText: string | null;
  bhk: number | null;
  max: number | null;
}
export interface CustomerLine extends CustomerInput {
  id: string;
  type: Pick<Entry, 'en' | 'hi' | 'gu'> | null;
  status: EnquiryState;
  callAt: string | null;
  at: string;
}
interface BookVisit {
  id: string;
  at: string;
  state: CustomerVisitState;
  property: OpenLine | null;
  place: string | null;
}
export interface CustomerFull extends CustomerLine {
  callAbout: string | null;
  enquiryId: string | null;
  notes: { id: string; text: string; at: string }[];
  visits: BookVisit[];
}
export interface BrokerDay {
  calls: { id: string; name: string; phone: string | null; at: string; about: string | null }[];
  callsTotal: number;
  /** Reminders of the private diary for today, and late ones. */
  notes: DiaryNote[];
  visits: { of: 'customer' | 'enquiry'; id: string; name: string | null; waits?: true; at: string; property: OpenLine | null; place: string | null }[];
}

export const BOOK_VISIT_TONE: Record<CustomerVisitState, BadgeTone> = { PLANNED: 'warn', DONE: 'ok', OFF: 'off' };

/** "Buy: 3 BHK Flat, Zanzarda Road" */
export function wantsOf(c: Pick<CustomerLine, 'purpose' | 'bhk' | 'type' | 'areaText'>, messages: Messages, locale: Locale): string {
  const what = [c.bhk ? fill(c.bhk === SEARCH_BHK.at(-1) ? messages.find.bhkMore : messages.property.bhkOf, { n: c.bhk }) : null, c.type ? nameIn(c.type, locale) : null].filter(Boolean).join(' ');
  const more = [what, c.areaText].filter(Boolean).join(', ');
  const start = messages.book[c.purpose === 'RENT' ? 'rent' : 'buy'];
  return more ? `${start}: ${more}` : start;
}
/** "Up to ₹45 lakh", on rent "Up to ₹12,000 a month". */
export const budgetOf = ({ max, purpose }: Pick<CustomerLine, 'max' | 'purpose'>, messages: Messages): string | null =>
  max === null ? null : fill(purpose === 'RENT' ? messages.book.upToRent : messages.book.upTo, { m: purpose === 'RENT' ? rupees(max) : priceText(max, messages.money) });

const DAY = 86_400_000;
/** Whole days between today and that day in India: below 0 = late. */
const daysTo = (at: string): number => Math.round((Date.parse(indiaTime(at).day) - Date.parse(todayDay())) / DAY);
export const isDue = (at: string): boolean => daysTo(at) <= 0;
/** "Today, 11:00 AM", "2 days late", "28/12/2026, 11:00 AM". */
export function callText(at: string, t: Messages['book']): { text: string; tone: BadgeTone } {
  const days = daysTo(at);
  const { day, time } = indiaTime(at);
  if (days < 0) return { text: days === -1 ? t.lateOne : fill(t.late, { n: -days }), tone: 'bad' };
  return days === 0 ? { text: fill(t.today, { t: time }), tone: 'warn' } : { text: `${dayDate(day)}, ${time}`, tone: 'off' };
}

export function bookWrong(code: string | undefined, t: Messages['book']['wrong']): string {
  switch (code) {
    case 'CUSTOMER_GONE':
      return t.GONE;
    case 'LISTING_GONE':
      return t.PROPERTY;
    default:
      return t.FAIL;
  }
}

/** To which brokers the wish of a customer went: GET /broker/needs/:id (Phase 5.8). */
export interface NeedLine {
  id: string;
  number: string;
  name: string;
  state: AgreementState;
  at: string;
}
/** Something stands there that another broker could look for; a budget alone is not enough. */
export const isWish = (c: Pick<CustomerLine, 'typeId' | 'areaText' | 'bhk'>): boolean => Boolean(c.typeId || c.areaText || c.bhk);
/** Who registered a customer first for a property: GET /broker/claims. */
export interface PropertyClaims {
  may: boolean;
  total: number;
  items: { id: string; by: string; at: string; mine: boolean; customer: { id: string; name: string } | null }[];
}
export interface CustomerClaim {
  id: string;
  at: string;
  property: OpenLine | null;
}
export interface ClaimAnswer {
  /** THEIRS = a project whose builder knows this customer already (Phase 6.7). */
  state: 'YOURS' | 'SAME' | 'TAKEN' | 'THEIRS';
  by: string | null;
  at: string | null;
}
export function claimWrong(code: string | undefined, { agreement, book, claims, sales }: Messages): string {
  switch (code) {
    case 'CLAIMS_FULL':
      return claims.full;
    case 'CUSTOMER_NO_PHONE':
      return claims.noPhone;
    case 'CLAIM_CHANGED':
      return sales.customers.changed;
    case 'AGREEMENT_GONE':
      return agreement.wrong.CHANGED;
    default:
      return bookWrong(code, book.wrong);
  }
}
