import { NETWORK_MOST, type NetworkAccess } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import type { Terms } from '../_agreement/agreement-types';
import type { OpenLine } from '../_find/find-types';
import type { ListingLine } from '../_property/property-types';

export const LOCK = 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4';
/** Answers of /network and /my-listings/:id/doors (apps/api/src/agreements/network-view.ts). */
export interface Offer {
  id: string;
  terms: Terms;
  access: NetworkAccess;
  /** So many brokers have it from here now. */
  taken: number;
  since: string;
}
export interface NetworkLine extends Offer {
  property: OpenLine;
  from: string;
  mine: boolean;
  agreement: { id: string; active: boolean } | null;
}
export interface MyNetworkLine extends Offer {
  listing: ListingLine;
  asks: number;
}
/** What a demo is told (V3-11): the number and a few of them. */
export interface NetworkGlimpse {
  total: number;
  items: OpenLine[];
}
export interface Doors {
  website: boolean;
  offer: Offer | null;
}

export const isTaken = (o: Offer): boolean => o.access === 'FIVE' && o.taken >= NETWORK_MOST;
/** Who may have it, or how this broker stands with it. */
export function standOf(n: NetworkLine, t: Messages['network']): [BadgeTone, string] {
  if (n.mine) return ['info', t.yours];
  if (n.agreement) return n.agreement.active ? ['ok', t.has] : ['warn', t.asked];
  return isTaken(n) ? ['off', t.full.replace(/[.।]$/, '')] : ['info', t.access[n.access]];
}
/** "With 2 brokers", nothing as long as nobody has it. */
export const takenText = (n: number, t: Messages['network']): string | null => (n === 0 ? null : n === 1 ? t.takenOne : fill(t.taken, { n }));
