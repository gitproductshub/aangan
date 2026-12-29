import type { Pin } from '@aangan/validation';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { OPEN_VENDOR } from '../broker/broker-cards.js';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { PUBLIC_SHOP, type ShopCard, shopCards } from '../vendor/shop-cards.js';
import { kinds, pinOf } from '../vendor/shop.service.js';
import { type ShopStars, shopStars } from '../vendor/shop-stars.js';
import { type ServiceView, type ShopFileView, shopWork } from '../vendor/shop-work.js';
import { dailyPage } from './daily-list.js';

export interface SiteVendors extends ListPage<ShopCard> {
  /** What can be chosen above the list: Super Admin's categories. */
  categories: (Names & { id: string })[];
}
export interface SiteVendorPage extends ShopCard {
  address: string | null;
  /** Minutes after midnight, both or none; the days it is closed, 0 = Sunday. */
  opensAt: number | null;
  closesAt: number | null;
  closedDays: number[];
  /** Exactly where it is, when the vendor put it on the map (Phase 8.3). */
  pin: Pin | null;
  /** The picture, big. */
  picture: string | null;
  /** What it offers with its rates, and photos and videos of old work (Phase 8.2). */
  services: ServiceView[];
  files: ShopFileView[];
  /** What customers say (Phase 8.4). */
  reviews: ShopStars;
}
export interface VendorFilter {
  category?: string;
  city?: string;
}

const SYSTEM = { kind: 'system', reason: 'public pages of vendors' } as const;

/** Directory > Vendors of the public website with category and city (Web Profiles), and the page of one shop (P6; Phase 8.1). Only who can work now and filled in the page. */
@Injectable()
export class SiteVendorsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  list(who: DbActor, page: ListQuery, { category, city }: VendorFilter): Promise<SiteVendors> {
    const does = category ? Prisma.sql`AND EXISTS (SELECT 1 FROM vendor_categories c WHERE c.shop_id = s.id AND c.category_id = ${category}::uuid)` : Prisma.empty;
    // The city of an account is typed: any of the three names of the one in the list.
    const there = city ? Prisma.sql`AND EXISTS (SELECT 1 FROM list_entries e WHERE e.id = ${city}::uuid AND e.kind = 'CITY' AND lower(trim(u.city)) IN (lower(trim(e.name_en)), lower(trim(e.name_hi)), lower(trim(e.name_gu))))` : Prisma.empty;
    return this.database.run(SYSTEM, async (db) => {
      const found = await dailyPage<{ id: string }>(db, page, Prisma.sql`s.id`, Prisma.sql`s.id`, Prisma.sql`${open(who)} ${does} ${there}`);
      return { ...found, items: await shopCards(db, this.config.hashSecret, found.items.map((r) => r.id)), categories: (await kinds(db)).map((e) => ({ id: e.id, ...names(e) })) };
    });
  }

  one(who: DbActor, id: string): Promise<SiteVendorPage> {
    return this.database.run(SYSTEM, async (db) => {
      const [row] = await db.$queryRaw<{ user_id: string; address: string | null; photo_id: string | null; opens_at: number | null; closes_at: number | null; closed_days: number[]; lat: unknown; lng: unknown }[]>`
        SELECT s.user_id, s.address, s.photo_id, s.opens_at, s.closes_at, s.closed_days, s.lat, s.lng ${open(who)} AND s.id = ${id}::uuid`;
      const [card] = row ? await shopCards(db, this.config.hashSecret, [id]) : [];
      if (!row || !card) throw refuse('SHOP_GONE', HttpStatus.NOT_FOUND);
      return { ...card, address: row.address, opensAt: row.opens_at, closesAt: row.closes_at, closedDays: row.closed_days, pin: pinOf(row), picture: row.photo_id && fileLink(this.config.hashSecret, row.photo_id, 'big'), ...(await shopWork(db, this.config.hashSecret, id)), reviews: await shopStars(db, row.user_id) };
    });
  }
}

/** A test account that is open in this browser sees the test shops, everybody else the real ones; never both. */
const open = (who: DbActor) => Prisma.sql`FROM vendor_shops s JOIN users u ON u.id = s.user_id WHERE ${PUBLIC_SHOP} AND ${OPEN_VENDOR} AND s.is_test = ${who.kind === 'member'}`;
