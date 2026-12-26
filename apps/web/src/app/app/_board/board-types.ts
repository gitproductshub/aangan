import type { DealKind } from '@aangan/validation';
import { fill, type Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { monthName, weekdayName } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import type { EnquiryLine } from '../_enquiry/enquiry-types';
import type { OpenLine } from '../_find/find-types';

export const PERIODS = ['today', 'week', 'month', 'year'] as const;
export type Period = (typeof PERIODS)[number];
/** Now, and the same time before. */
type Pair = [now: number, before: number];

/** GET /broker/dashboard (apps/api/src/broker/reports.service.ts). */
export interface BoardData {
  period: Period;
  year: number;
  since: number;
  earned: Pair;
  /** null = still to come. */
  points: { day: string; amount: number | null }[];
  stats: Record<'enquiries' | 'visits' | 'listings' | 'deals', Pair>;
  fees: { total: number; came: number };
  recent: EnquiryLine[];
  top: { property: OpenLine; enquiries: number; visits: number } | null;
}
export interface MonthFigures {
  month: string;
  earned: number;
  enquiries: number;
  visits: number;
  listings: number;
  customers: number;
  agreements: number;
  deals: Record<DealKind, { n: number; fee: number }>;
}
/** GET /broker/reports: a financial year. */
export interface ReportData {
  year: number;
  since: number;
  months: MonthFigures[];
  asked: { property: OpenLine; n: number }[];
}

/** "₹18,500 more than yesterday" as a small pill: up, down, or the words for a beginning; null = nothing to compare with. */
export function trendOf({ earned: [now, before], period, year, since }: BoardData, t: Messages['brokerHome']): { text: string; tone: 'up' | 'down' | 'same' } | null {
  if (before === 0) {
    if (now === 0) return { text: t.noData, tone: 'same' };
    return period === 'year' && year === since ? { text: t.firstYear, tone: 'same' } : null;
  }
  const v = period === 'year' ? fill(t.vsYear, { y: year - 1 }) : (t.vs[PERIODS.indexOf(period)] ?? '');
  const n = Math.round(((now - before) / before) * 100);
  if (n === 0) return { text: fill(t.even, { n, v }), tone: 'same' };
  return n > 0 ? { text: fill(t.up, { n, v }), tone: 'up' } : { text: fill(t.down, { n: -n, v }), tone: 'down' };
}
export const earnedLabel = (d: BoardData, t: Messages['brokerHome']): string => (d.period === 'year' ? fill(t.earnYear, { y: d.year }) : (t.earn[PERIODS.indexOf(d.period)] ?? ''));

/** The name of a column: the day, or the month. */
export const pointName = (d: BoardData, day: string, locale: Locale): string => (d.period === 'today' || d.period === 'week' ? weekdayName(day, locale, 'short') : monthName(day, locale, 'short'));
export const amountText = (amount: number | null): string => (amount ? rupees(amount) : '—');

/** The last column that is not still to come. */
export const lastOf = (d: BoardData): number => d.points.reduce((last, p, i) => (p.amount === null ? last : i), 0);

/** Three even steps over the highest value: 1, 2, 2.5 or 5 and noughts. */
export function stepOf(highest: number): number {
  const raw = Math.max(1000, highest / 3);
  const tens = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5].find((f) => f * tens >= raw) ?? 10) * tens;
}
/** "0", "2.5k", "1L", "1.5Cr" beside the lines of the chart. */
export function tickText(n: number): string {
  const short = (by: number, unit: string) => `${Math.round((n / by) * 10) / 10}${unit}`;
  if (n >= 10_000_000) return short(10_000_000, 'Cr');
  if (n >= 100_000) return short(100_000, 'L');
  return n === 0 ? '0' : short(1000, 'k');
}
