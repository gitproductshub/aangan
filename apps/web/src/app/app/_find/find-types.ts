import { type Furnishing, type ListingFields, type ListingPurpose, type Possession, type PropertyForm, purposeFits, searchMore, type SearchMore, type SearchSort, type Tenant, type Zone } from '@aangan/validation';
import type { Around } from '../_property/MapView';
import type { Entry, ListingLine, Shown } from '../_property/property-types';

/** Answers of GET /properties and /properties/:id (apps/api/src/listings/open-view.ts): never who the owner is or the exact place. */
export interface OpenLine extends Pick<ListingLine, 'id' | 'purpose' | 'typeId' | 'type' | 'form' | 'city' | 'area' | 'bhk' | 'size' | 'unit' | 'price' | 'cover' | 'confirmedAt' | 'negotiating'>, Pick<ListingFields, 'deposit' | 'furnishing' | 'tenants'> {
  /** Sold or rented out in the last 30 days. */
  sold: boolean;
  saved: boolean;
  /** The member's own one. */
  mine: boolean;
}
export interface OpenPage extends OpenLine, Omit<Shown, keyof OpenLine> {
  near: Around | null;
  /** This member's enquiry about it. */
  asked: string | null;
  like: OpenLine[];
}

/** What somebody looks for. */
export interface Wish {
  purpose: ListingPurpose;
  q: string;
  cityId: string | null;
  areaId: string | null;
  typeId: string | null;
  form: PropertyForm | null;
  min: number | null;
  max: number | null;
  more: { bhk?: number; furnishing?: Furnishing; tenants?: Tenant; possession?: Possession; zone?: Zone; road?: true };
  sort: SearchSort;
}
export const noWish = (purpose: ListingPurpose): Wish => ({ purpose, q: '', cityId: null, areaId: null, typeId: null, form: null, min: null, max: null, more: {}, sort: 'NEW' });

/** Steps of the budget, in rupees. */
export const BUDGET: Record<ListingPurpose, readonly number[]> = {
  SELL: [500_000, 1_000_000, 2_000_000, 3_000_000, 5_000_000, 7_500_000, 10_000_000, 20_000_000, 50_000_000],
  RENT: [3000, 5000, 10_000, 15_000, 20_000, 30_000, 50_000, 100_000],
};

/** Another kind: the answers that do not fit it any more go. */
export function withType(wish: Wish, type: Entry | null): Wish {
  const form = type?.form ?? null;
  const fits = searchMore({ form, purpose: wish.purpose });
  const more = Object.fromEntries(Object.entries(wish.more).filter(([key]) => fits.includes(key as SearchMore)));
  return { ...wish, typeId: type?.id ?? null, form, more };
}
/** Buy or rent: another budget, and a kind that is never given on rent goes. */
export function withPurpose(wish: Wish, purpose: ListingPurpose): Wish {
  if (purpose === wish.purpose) return wish;
  const next = { ...wish, purpose, min: null, max: null };
  const stays = wish.typeId !== null && purposeFits(purpose, wish.form ?? 'OTHER');
  return withType(next, stays ? ({ id: wish.typeId, form: wish.form } as Entry) : null);
}
/** So many filters are set beside kind, city and words. */
export const moreCount = (wish: Wish): number => Object.keys(wish.more).length;
export const isNarrow = (w: Wish): boolean => Boolean(w.q || w.areaId || w.typeId || w.min || w.max || moreCount(w));

export function findPath({ purpose, q, cityId, areaId, typeId, min, max, more, sort }: Wish): string {
  const { tenants, road, ...rest } = more;
  const asked = { purpose, q, cityId, areaId, typeId, min, max, ...rest, tenant: tenants, road: road && '1', sort: sort === 'NEW' ? null : sort };
  return `/properties?${new URLSearchParams(Object.entries(asked).flatMap(([key, value]) => (value ? [[key, String(value)]] : [])))}`;
}
