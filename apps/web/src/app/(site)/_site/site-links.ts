import type { ListingPurpose } from '@aangan/validation';

/** "List property free" and "I want to sell": straight to it, or first a free account. */
export const listPath = (loggedIn: boolean): string => (loggedIn ? '/app/listings/add' : '/register');

/** Budgets of the search box, in rupees: [from, to]; the words are in the language files, in this order. */
export const BUDGETS: Record<ListingPurpose, readonly (readonly [number | null, number | null])[]> = {
  SELL: [[null, null], [null, 5_000_000], [5_000_000, 10_000_000], [10_000_000, null]],
  RENT: [[null, null], [null, 10_000], [10_000, 25_000], [25_000, null]],
};

/** The address of a search: only what was chosen. */
export function searchPath(purpose: ListingPurpose, asked: { q?: string; type?: string; min?: number | null; max?: number | null; near?: '1' } = {}): string {
  const all = { for: purpose, ...asked };
  return `/properties?${new URLSearchParams(Object.entries(all).flatMap(([key, value]) => (value ? [[key, String(value)]] : [])))}`;
}
