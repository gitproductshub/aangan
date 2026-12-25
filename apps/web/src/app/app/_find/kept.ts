import type { ListingPurpose } from '@aangan/validation';
import { FIRST, type Place } from '../_admin/useList';
import { noWish, type Wish, withPurpose } from './find-types';

export interface FindView {
  wish: Wish;
  /** What stands in the search box, also while it is typed. */
  text: string;
  place: Place;
  /** "More filters" is open. */
  open: boolean;
  /** The city came from the member or was chosen by him: it is not set again. */
  cityKnown: boolean;
}
/** Coming back from a property shows the same search (this tab, this login). */
let kept: { memberId: string; view: FindView } | null = null;

export const keepFind = (memberId: string, view: FindView): void => void (kept = { memberId, view });
export const keptFind = (memberId: string, purpose: ListingPurpose): FindView => (kept?.memberId === memberId ? kept.view : { wish: noWish(purpose), text: '', place: FIRST, open: false, cityKnown: false });
/** "Search property" or "Take on rent" of Home: the same wish, but to buy or to rent. */
export function startFind(purpose: ListingPurpose): void {
  if (kept && kept.view.wish.purpose !== purpose) kept = { ...kept, view: { ...kept.view, wish: withPurpose(kept.view.wish, purpose), place: FIRST } };
}
