import { type Furnishing, FURNISHINGS, type ListingFields, type ListingPurpose, type Possession, POSSESSIONS, type PropertyForm, purposeFits, SEARCH_BHK, searchMore, type SearchMore, type SearchSort, type Tenant, TENANTS, type Zone, ZONES } from '@aangan/validation';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import type { AccountRole } from '../../../lib/panel-nav';
import type { Around } from '../_property/MapView';
import type { Entry, Listed, ListingLine, PriceStep, Shown } from '../_property/property-types';

/** Answers of GET /properties and /properties/:id (apps/api/src/listings/open-view.ts): never who the owner is or the exact place. */
export interface OpenLine extends Pick<ListingLine, 'id' | 'purpose' | 'typeId' | 'type' | 'form' | 'city' | 'area' | 'bhk' | 'size' | 'unit' | 'price' | 'cover' | 'confirmedAt' | 'negotiating'>, Pick<ListingFields, 'deposit' | 'furnishing' | 'tenants'>, Listed {
  /** Sold or rented out in the last 30 days. */
  sold: boolean;
  saved: boolean;
  /** The member's own one. */
  mine: boolean;
  /** "Near me": so many km from there, about. */
  away?: number;
}
export interface OpenPage extends OpenLine, Omit<Shown, keyof OpenLine> {
  near: Around | null;
  /** The oldest first; empty as long as the price never changed. */
  prices: PriceStep[];
  /** Stars of the owner, from three ratings on. */
  rating: { stars: number; n: number } | null;
  /** This member said that something is wrong with it. */
  reported: boolean;
  /** This member's enquiry about it. */
  asked: string | null;
  /** The owner gave it to a broker: he is asked (Phase 3.9). */
  broker: boolean;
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
  /** "Near me": then the city and the area do not count. */
  near: { lat: number; lng: number; km: number } | null;
  sort: SearchSort;
}
export const NEAR_START_KM = 10;
export const noWish = (purpose: ListingPurpose): Wish => ({ purpose, q: '', cityId: null, areaId: null, typeId: null, form: null, min: null, max: null, more: {}, near: null, sort: 'NEW' });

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
/** What can be asked about it; a developer looks only for land, also before he chose the kind (Phase 7.8). */
export const moreFor = (wish: Wish, role: AccountRole): SearchMore[] => searchMore(role === 'DEVELOPER' && !wish.form ? { ...wish, form: 'LAND' } : wish);
/** So many filters are set beside kind, city and words. */
export const moreCount = (wish: Wish): number => Object.keys(wish.more).length;
export const isNarrow = (w: Wish): boolean => Boolean(w.q || w.near || w.areaId || w.typeId || w.min || w.max || moreCount(w));

export function findPath({ purpose, q, cityId, areaId, typeId, min, max, more, near, sort }: Wish): string {
  const { tenants, road, ...rest } = more;
  const asked = { purpose, q, ...(near ?? { cityId, areaId }), typeId, min, max, ...rest, tenant: tenants, road: road && '1', sort: sort === 'NEW' ? null : sort };
  return `/properties?${new URLSearchParams(Object.entries(asked).flatMap(([key, value]) => (value ? [[key, String(value)]] : [])))}`;
}
/** The answers of every "more" question. */
export const moreAnswers = ({ find: t, property: p }: Messages): Record<SearchMore, [string | number | true, string][]> => ({
  bhk: SEARCH_BHK.map((n) => [n, n === SEARCH_BHK.at(-1) ? fill(t.bhkMore, { n }) : fill(p.bhkOf, { n })]),
  tenants: TENANTS.map((v) => [v, p.tenant[v]]),
  furnishing: FURNISHINGS.map((v) => [v, p.furnishings[v]]),
  possession: POSSESSIONS.map((v) => [v, p.possessions[v]]),
  zone: ZONES.map((v) => [v, p.zones[v]]),
  road: [[true, p.yes]],
});
