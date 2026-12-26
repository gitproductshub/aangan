import type { AuthMember } from '../auth/auth.service.js';
import { tabWhere } from '../agreements/agreement-state.js';
import type { Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { openLine, type OpenLine, openLineOf } from '../listings/open-view.js';

/** What a broker may show and sell: his own Live property and what owners gave him by agreement. */
export async function mayShow(db: Db, member: AuthMember): Promise<Prisma.ListingWhereInput> {
  const given = await db.agreement.findMany({ where: tabWhere('active', member.userId, new Date()), select: { listingId: true } });
  return { status: 'LIVE', deletedAt: null, OR: [{ ownerId: member.userId }, { id: { in: given.flatMap((a) => a.listingId ?? []) } }] };
}

/** The properties of these lines of his book, one question for all of them; also the ones that are sold by now. */
export async function shownPlaces(db: Db, secret: string, member: AuthMember, lines: { listingId: string | null }[]): Promise<Map<string, OpenLine>> {
  const ids = lines.flatMap((line) => line.listingId ?? []);
  if (ids.length === 0) return new Map();
  const rows = await db.listing.findMany({ where: { id: { in: ids }, deletedAt: null }, ...openLineOf(member.userId) });
  return new Map(rows.map((row) => [row.id, openLine(secret, member.userId, row)]));
}
