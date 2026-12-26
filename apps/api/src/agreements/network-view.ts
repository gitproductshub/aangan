import { type FeeKind, NETWORK_MOST, type NetworkAccess } from '@aangan/validation';
import type { Db } from '../database/database.service.js';
import type { NetworkOffer } from '../generated/prisma/client.js';
import type { ListingLine } from '../listings/listing-view.js';
import type { PublicLine } from '../listings/open-view.js';
import type { Terms } from './agreement-view.js';

/** What stands in the Broker Network about a property (V3-9, V4-2; Phase 5.7). */
export interface Offer {
  id: string;
  terms: Terms;
  access: NetworkAccess;
  /** So many brokers have it from here now. */
  taken: number;
  since: string;
}
/** One property as every broker finds it: what everybody may see of a property, and the terms. Never its address, nor anything about its owner. */
export interface NetworkLine extends Offer {
  property: PublicLine;
  /** The broker who put it in. */
  from: string;
  mine: boolean;
  /** This broker asked for it, or has it: that agreement. */
  agreement: { id: string; active: boolean } | null;
}
/** One of the member's own. */
export interface MyNetworkLine extends Offer {
  listing: ListingLine;
  /** So many wait for his yes. */
  asks: number;
}
/** All that a broker is told in his demo (V3-11): how many there are, and a few without a name. */
export interface NetworkGlimpse {
  total: number;
  items: PublicLine[];
}

export async function takenOf(db: Db, offers: string[]): Promise<Map<string, number>> {
  if (offers.length === 0) return new Map();
  const rows = await db.$queryRaw<{ id: string; n: bigint }[]>`SELECT id, n FROM network_taken(${offers}::uuid[])`;
  return new Map(rows.map((r) => [r.id, Number(r.n)]));
}

/** Places that are free; null = there is no number for this one. */
export async function placesLeft(db: Db, offerId: string): Promise<number | null> {
  const offer = await db.networkOffer.findUnique({ where: { id: offerId }, select: { access: true } });
  if (offer?.access !== 'FIVE') return null;
  return Math.max(0, NETWORK_MOST - ((await takenOf(db, [offerId])).get(offerId) ?? 0));
}

export const offerView = (o: NetworkOffer, taken: Map<string, number>): Offer => ({
  id: o.id,
  terms: { feeKind: o.feeKind as FeeKind, fee: Number(o.fee), days: o.days, exclusive: false, words: o.words },
  access: o.access as NetworkAccess,
  taken: taken.get(o.id) ?? 0,
  since: o.createdAt.toISOString(),
});
