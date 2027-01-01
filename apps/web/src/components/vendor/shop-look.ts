import type { RateUnit, ShopRatingPoint } from '@aangan/validation';
import type { KeptFile, Names } from '../../app/app/_property/property-types';
import { fill } from '../../i18n/config';
import type { Messages } from '../../i18n/en';
import { rupees } from '../../lib/money';

/** What everybody may know of a shop (apps/api/src/vendor/shop-cards.ts). */
export interface ShopCard {
  id: string;
  name: string;
  city: string | null;
  photo: string | null;
  categories: Names[];
  /** Empty = the whole city. */
  areas: Names[];
  /** Aangan checked its name and address (Phase 8.4). */
  verified: boolean;
  /** From three ratings on. */
  /** It paid for a place on top (Phase 11.9). */
  featured?: boolean;
  rating: { stars: number; n: number } | null;
}
/** Minutes after midnight, both or none; the days it is closed, 0 = Sunday. */
export interface ShopHours {
  opensAt: number | null;
  closesAt: number | null;
  closedDays: number[];
}
/** One thing a shop sells or does (apps/api/src/vendor/shop-work.ts). */
/** Stars and ready words of its customers, only all together (apps/api/src/vendor/shop-stars.ts). */
export interface ShopStars {
  n: number;
  stars: number | null;
  spread: number[];
  points: { point: ShopRatingPoint; n: number }[];
  /** Own words of customers that Aangan has read (Phase 10.10), the newest first. */
  words?: { text: string; at: string }[];
}
export interface ShopService {
  id: string;
  name: string;
  about: string | null;
  /** Whole rupees for one `unit`; both or none. */
  rate: number | null;
  unit: RateUnit | null;
  photo: string | null;
  picture: string | null;
}
export type ShopFile = KeptFile<'PHOTO' | 'VIDEO'>;
/** "₹45 per sq ft", or "Ask for the price". */
export const rateText = ({ rate, unit }: Pick<ShopService, 'rate' | 'unit'>, t: Messages['site']['vendors']) => (rate === null || unit === null ? t.ask : fill(t.per[unit], { r: rupees(rate) }));
/** Monday first, as in the calendar. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;

/** null = the shop says nothing about its hours. */
export function openNow({ opensAt, closesAt, closedDays }: ShopHours, { weekday, minutes }: { weekday: number; minutes: number }): boolean | null {
  if (opensAt === null || closesAt === null) return null;
  return !closedDays.includes(weekday) && minutes >= opensAt && minutes < closesAt;
}
