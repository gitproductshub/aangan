import type { ListingPurpose } from '@aangan/validation';
import type { Db } from '../database/database.service.js';

/** Only the role of the one who is asked about a property, never who that is. */
type ListedBy = 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN';
export interface Listed {
  by: ListedBy | null;
}
export interface PriceStep {
  price: number;
  at: string;
}
const MOST_PRICES = 6;

/** The same lines with "Listed by": one question to the database, however many they are. */
export async function withListedBy<T extends { id: string }>(db: Db, lines: T[]): Promise<(T & Listed)[]> {
  if (lines.length === 0) return [];
  const by = await db.$queryRaw<{ id: string; role: ListedBy }[]>`SELECT id, role FROM listings_by(${lines.map((l) => l.id)}::uuid[])`;
  return lines.map((l) => ({ ...l, by: by.find((b) => b.id === l.id)?.role ?? null }));
}

/** The oldest first; empty as long as the price never changed. */
export async function pricesOf(db: Db, listingId: string, purpose: ListingPurpose): Promise<PriceStep[]> {
  const rows = await db.listingPrice.findMany({ where: { listingId, purpose }, orderBy: [{ at: 'desc' }, { id: 'desc' }], take: MOST_PRICES, select: { price: true, at: true } });
  return rows.length > 1 ? rows.reverse().map((p) => ({ price: Number(p.price), at: p.at.toISOString() })) : [];
}
