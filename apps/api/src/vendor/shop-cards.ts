import { isIn, OPEN_VENDOR } from '../broker/broker-cards.js';
import type { Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import { starsOf } from './shop-stars.js';
import { type Names, names } from '../listings/listing-view.js';

/**
 * The shop of a vendor as everybody sees it (P6; Phase 8.1): on the website and wherever somebody chooses one. Written field by field: never a
 * number, an email or an id of his account.
 */
export interface ShopCard {
  id: string;
  name: string;
  city: string | null;
  /** The picture, small: a link that works for an hour or two. */
  photo: string | null;
  categories: Names[];
  /** Empty = the whole city. */
  areas: Names[];
  /** Looked at by Aangan (P6 "Verified badge"; Phase 8.4). */
  verified: boolean;
  /** From three ratings on (P6 "Rating"). */
  rating: { stars: number; n: number } | null;
  /** It paid for a place on top, and this is its turn (Phase 11.9). */
  featured?: boolean;
}

/** `vendor_shops s`: it said enough about itself to be shown to everybody. A category that Super Admin hid does not count. */
export const PUBLIC_SHOP = Prisma.sql`s.name IS NOT NULL AND EXISTS (SELECT 1 FROM vendor_categories vc JOIN list_entries e ON e.id = vc.category_id WHERE vc.shop_id = s.id AND e.hidden_at IS NULL)`;

const NAMES = { nameEn: true, nameHi: true, nameGu: true } as const;

/** The cards of these shops, in the order asked for. The caller decides which may be shown; the same few questions to the database, however many they are. */
export async function shopCards(db: Db, secret: string, ids: string[]): Promise<ShopCard[]> {
  if (ids.length === 0) return [];
  const rows = await db.vendorShop.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      photoId: true,
      user: { select: { city: true, reraNumbers: { where: { kind: 'SHOP', status: 'VERIFIED' }, take: 1, select: { id: true } } } },
      categories: { where: { category: { hiddenAt: null } }, orderBy: { categoryId: 'asc' }, select: { category: { select: NAMES } } },
      areas: { where: { area: { hiddenAt: null } }, orderBy: { areaId: 'asc' }, select: { area: { select: { ...NAMES, parent: { select: NAMES } } } } },
    },
  });
  const stars = await starsOf(db, ids);
  return ids.flatMap((id) => {
    const row = rows.find((r) => r.id === id);
    if (!row?.name) return [];
    const { city, reraNumbers } = row.user;
    const own = stars.find((s) => s.id === id);
    // He moved to another city: the areas of the old one say nothing any more.
    const areas = row.areas.filter(({ area }) => area.parent && isIn(city, names(area.parent)));
    return [{ id, name: row.name, city, photo: row.photoId && fileLink(secret, row.photoId, 'small'), categories: row.categories.map((c) => names(c.category)), areas: areas.map((a) => names(a.area)), verified: reraNumbers.length > 0, rating: own ? { stars: own.stars, n: own.n } : null }];
  });
}

/** The page of this vendor that everybody can open now; null = there is none. The caller reads as the system. */
export async function publicShop(db: Db, userId: string): Promise<{ id: string; name: string } | null> {
  const [shop] = await db.$queryRaw<{ id: string; name: string }[]>`SELECT s.id, s.name FROM vendor_shops s JOIN users u ON u.id = s.user_id WHERE s.user_id = ${userId}::uuid AND ${PUBLIC_SHOP} AND ${OPEN_VENDOR}`;
  return shop ?? null;
}
