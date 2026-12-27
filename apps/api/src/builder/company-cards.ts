import type { Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';

/**
 * The company of a builder or a developer as everybody sees it (P2 and P3 Company; Phase 6.1, 7.1): on the website and wherever somebody chooses one. Written field by
 * field: never a number, an email or an id of an account.
 */
export interface CompanyCard {
  id: string;
  /** Whose it is. */
  role: 'BUILDER' | 'DEVELOPER';
  name: string;
  city: string | null;
  /** It works since this year. */
  since: number;
  /** The logo, small: a link that works for an hour or two. */
  logo: string | null;
  /** The RERA number, only when Aangan gave the badge. */
  rera: string | null;
  /** So many projects are up. */
  projects: number;
}

/** `companies c`: it said enough about itself to be shown to everybody. */
export const PUBLIC_COMPANY = Prisma.sql`c.name IS NOT NULL AND c.since_year IS NOT NULL`;

/** The cards of these companies, in the order asked for. The caller decides which may be shown; two questions to the database, however many they are. */
export async function companyCards(db: Db, secret: string, ids: string[]): Promise<CompanyCard[]> {
  if (ids.length === 0) return [];
  const rows = await db.company.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, sinceYear: true, logoId: true, _count: { select: { projects: { where: { status: 'LIVE', deletedAt: null } } } }, owner: { select: { role: true, city: true, reraNumbers: { where: { status: 'VERIFIED' }, take: 1, select: { number: true } } } } } });
  return ids.flatMap((id) => {
    const row = rows.find((r) => r.id === id);
    if (!row?.name || !row.sinceYear) return [];
    return [{ id, role: row.owner.role === 'DEVELOPER' ? 'DEVELOPER' : 'BUILDER', name: row.name, city: row.owner.city, since: row.sinceYear, logo: row.logoId && fileLink(secret, row.logoId, 'small'), rera: row.owner.reraNumbers[0]?.number ?? null, projects: row._count.projects }];
  });
}
