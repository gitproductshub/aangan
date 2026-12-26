import type { Listed, ListingLine, PriceStep, Shown } from '../../app/app/_property/property-types';
import type { Around } from '../../app/app/_property/MapView';

/** One property on its short card. Every answer of the API that is shown as a card has these. */
export interface TileLine extends Pick<ListingLine, 'id' | 'purpose' | 'typeId' | 'form' | 'type' | 'city' | 'area' | 'bhk' | 'size' | 'unit' | 'price' | 'cover'>, Partial<Listed> {
  sold?: boolean;
  /** "Near me": so many km from there, about. */
  away?: number;
}
/** One property on its page. */
export interface Looked extends Omit<Shown, 'cover'>, Partial<Listed> {
  id: string;
  sold?: boolean;
  /** The owner's last "yes, still available". */
  confirmedAt: string | null;
  /** Somewhere in this circle. */
  near?: Around | null;
  /** The oldest first; empty as long as the price never changed. */
  prices?: PriceStep[];
}
