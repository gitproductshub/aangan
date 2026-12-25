import type { Db } from '../database/database.service.js';

/** The enquiry of this member about this property, to the one who is asked about it now: the owner, or the broker he gave it to (V3-5). */
export async function askedBefore(db: Db, userId: string, listingId: string): Promise<{ id: string; toId: string } | null> {
  const [found] = await db.$queryRaw<{ id: string; toId: string }[]>`SELECT e.id, e.to_id AS "toId" FROM enquiries e WHERE e.listing_id = ${listingId}::uuid AND e.from_id = ${userId}::uuid AND e.to_id = (SELECT listing_contact(${listingId}::uuid))`;
  return found ?? null;
}
