import type { EventKind, InThree } from '@aangan/validation';
import { dayDate, dayOf, indiaNow, indiaTime } from '../../../lib/date';
import type { EventFull } from '../../(site)/_site/site-types';

/** GET /admin/events (apps/api/src/events/admin-events.service.ts). */
export interface AdminEvent extends EventFull {
  cityId: string | null;
  shown: boolean;
  /** A member pays for it (Phase 11.9), and until when he has; null = Aangan's own. */
  paid: { by: string; until: string | null } | null;
}
export const EVENT_TABS = ['next', 'over'] as const;
export type EventTab = (typeof EVENT_TABS)[number];

/** The festivals of the plan (P1 "Akshay Tritiya, Dhanteras, Diwali offer"): titles to begin with. */
export const FESTIVALS: readonly InThree[] = [
  { en: 'Akshay Tritiya offer', hi: 'अक्षय तृतीया ऑफ़र', gu: 'અક્ષય તૃતીયા ઑફર' },
  { en: 'Dhanteras offer', hi: 'धनतेरस ऑफ़र', gu: 'ધનતેરસ ઑફર' },
  { en: 'Diwali offer', hi: 'दिवाली ऑफ़र', gu: 'દિવાળી ઑફર' },
];

/** What is typed about the time: days as DD/MM/YYYY, hours as minutes after midnight in India. */
export interface EventTime {
  first: string;
  last: string;
  from: number;
  until: number;
}
const ZONE = 5.5 * 3_600_000;
const minutesOf = (iso: string): number => indiaNow(Date.parse(iso)).minutes;
export const timeOf = (event?: Pick<AdminEvent, 'kind' | 'startsAt' | 'endsAt'>): EventTime =>
  event
    ? { first: dayDate(indiaTime(event.startsAt).day), last: dayDate(indiaTime(event.endsAt).day), ...(event.kind === 'OFFER' ? { from: 600, until: 1080 } : { from: minutesOf(event.startsAt), until: minutesOf(event.endsAt) }) }
    : { first: '', last: '', from: 600, until: 1080 };
/** "05/01/2027" of a real day of these years. */
export function isRightDay(text: string): boolean {
  const day = dayOf(text);
  return /^20\d\d-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}
/** The two moments; an offer counts from the first minute to the last one. */
export function momentsOf(kind: EventKind, { first, last, from, until }: EventTime): { startsAt: string; endsAt: string } {
  const at = (text: string, ms: number) => new Date(Date.parse(dayOf(text)) - ZONE + ms).toISOString();
  return kind === 'OFFER' ? { startsAt: at(first, 0), endsAt: at(last, 86_400_000 - 1000) } : { startsAt: at(first, from * 60_000), endsAt: at(last, until * 60_000) };
}
/** null = right; else which of the two is said under the last day. */
export function wrongTime(kind: EventKind, time: EventTime): 'order' | 'day' | null {
  if (!isRightDay(time.first) || !isRightDay(time.last)) return 'day';
  if (dayOf(time.last) < dayOf(time.first)) return 'order';
  // The hours count for each of its days.
  return kind !== 'OFFER' && time.until <= time.from ? 'order' : null;
}
