import type { Names } from '../../app/app/_property/property-types';

/** What everybody may know of a shop (apps/api/src/vendor/shop-cards.ts). */
export interface ShopCard {
  id: string;
  name: string;
  city: string | null;
  photo: string | null;
  categories: Names[];
  /** Empty = the whole city. */
  areas: Names[];
}
/** Minutes after midnight, both or none; the days it is closed, 0 = Sunday. */
export interface ShopHours {
  opensAt: number | null;
  closesAt: number | null;
  closedDays: number[];
}
/** Monday first, as in the calendar. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;

/** null = the shop says nothing about its hours. */
export function openNow({ opensAt, closesAt, closedDays }: ShopHours, { weekday, minutes }: { weekday: number; minutes: number }): boolean | null {
  if (opensAt === null || closesAt === null) return null;
  return !closedDays.includes(weekday) && minutes >= opensAt && minutes < closesAt;
}
