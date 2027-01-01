import { LAND_FORMS, type Pin, type PropertyForm, SETUP_KINDS, type SetupKind } from '@aangan/validation';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { OPEN_VENDOR } from '../broker/broker-cards.js';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import { pageWhere } from '../listings/listing-life.js';
import { refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { PUBLIC_SHOP, type ShopCard, shopCards } from '../vendor/shop-cards.js';
import { kinds, pinOf } from '../vendor/shop.service.js';
import { type ShopStars, shopStars } from '../vendor/shop-stars.js';
import { type ServiceView, type ShopFileView, shopWork } from '../vendor/shop-work.js';
import { dailyPage, promotedOf } from './daily-list.js';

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

/** "Aapki najdiki service" (P6; Phase 8.6): shops for this property. */
export interface NearServices {
  city: (Names & { id: string }) | null;
  items: ShopCard[];
  /** A home or a shop, and there is somebody for it: the Home Setup Package too. */
  setup: boolean;
}
/** The Home Setup Package (P6; Phase 8.6): for each of the four works the shops of one city. */
export interface HomeSetup {
  city: (Names & { id: string }) | null;
  steps: { kind: SetupKind; shops: ShopCard[] }[];
}

/** Kinds of work of every database (migration `lists`). */
const work = (n: number) => `01992000-0000-7000-8000-000000000${n}`;
const [ARCHITECT, INTERIOR, SURVEYOR, ELECTRIC, PAINTER, FURNITURE, PAINT, FARMING] = [202, 203, 204, 206, 207, 209, 211, 212].map(work) as [string, string, string, string, string, string, string, string];
/** Whom somebody looks for who looks at a property: in it, or on the land. */
const FOR_HOME = [INTERIOR, ELECTRIC, PAINTER, PAINT, FURNITURE];
const forLand = (form: PropertyForm) => (form === 'FARM' ? [SURVEYOR, FARMING, ARCHITECT] : [ARCHITECT, SURVEYOR]);
const STEPS: Record<SetupKind, string[]> = { INTERIOR: [INTERIOR], FURNITURE: [FURNITURE], ELECTRIC: [ELECTRIC], PAINT: [PAINTER, PAINT] };
const MOST_NEAR = 6;
const MOST_OF_STEP = 20;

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
    const there = city ? Prisma.sql`AND ${inCity(city)}` : Prisma.empty;
    return this.database.run(SYSTEM, async (db) => {
      const from = Prisma.sql`${open(who)} ${does} ${there}`;
      const top = await promotedOf(db, Prisma.sql`s.id`, from);
      const found = await dailyPage<{ id: string }>(db, page, Prisma.sql`s.id`, Prisma.sql`s.id`, from, top);
      return { ...found, items: marked(await shopCards(db, this.config.hashSecret, found.items.map((r) => r.id)), top), categories: (await kinds(db)).map((e) => ({ id: e.id, ...names(e) })) };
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

  /** Shops of its city that work in its area, one of each kind in turn. Two that paid for it stand first, with the word "Featured" (P6; Phase 11.9). */
  async near(who: DbActor, listingId: string): Promise<NearServices> {
    const listing = await this.database.run(who, (db) => db.listing.findFirst({ where: { id: listingId, status: 'LIVE', ...pageWhere(new Date()) }, select: { cityId: true, areaId: true, city: { select: CITY }, type: { select: { form: true } } } }));
    if (!listing) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
    const { cityId, areaId, city } = listing;
    if (!cityId || !city) return { city: null, items: [], setup: false };
    const form = (listing.type?.form ?? 'OTHER') as PropertyForm;
    const land = LAND_FORMS.includes(form);
    return this.database.run(SYSTEM, async (db) => {
      const kinds = land ? forLand(form) : FOR_HOME;
      const there = Prisma.sql`${inCity(cityId)} AND ${areaId ? inArea(cityId, areaId) : Prisma.sql`true`}`;
      const does = Prisma.sql`AND ${there} AND EXISTS (SELECT 1 FROM vendor_categories c JOIN list_entries k ON k.id = c.category_id WHERE c.shop_id = s.id AND k.hidden_at IS NULL AND k.id = ANY (${kinds}::uuid[]))`;
      const top = await promotedOf(db, Prisma.sql`s.id`, Prisma.sql`${open(who)} ${does}`, Prisma.sql`current_date::text || ${listingId}::text`);
      const found = await inTurn(db, who, kinds, MOST_NEAR, listingId, there);
      const items = marked(await shopCards(db, this.config.hashSecret, [...new Set([...top, ...found.map((f) => f.id)])].slice(0, MOST_NEAR)), top);
      return { city: { id: city.id, ...names(city) }, items, setup: !land && items.length > 0 };
    });
  }

  /** Without a city: the first one of the list. */
  setup(who: DbActor, cityId?: string): Promise<HomeSetup> {
    return this.database.run(SYSTEM, async (db) => {
      const city = await db.listEntry.findFirst({ where: { kind: 'CITY', hiddenAt: null, ...(cityId && { id: cityId }) }, orderBy: { id: 'asc' }, select: CITY });
      if (!city) return { city: null, steps: SETUP_KINDS.map((kind) => ({ kind, shops: [] })) };
      const found = await inTurn(db, who, SETUP_KINDS.flatMap((kind) => STEPS[kind]), MOST_OF_STEP, '', inCity(city.id));
      const ids = SETUP_KINDS.map((kind) => [...new Set(found.filter((f) => STEPS[kind].includes(f.kind)).map((f) => f.id))].slice(0, MOST_OF_STEP));
      const cards = await shopCards(db, this.config.hashSecret, [...new Set(ids.flat())]);
      return { city: { id: city.id, ...names(city) }, steps: SETUP_KINDS.map((kind, i) => ({ kind, shops: (ids[i] ?? []).flatMap((id) => cards.find((c) => c.id === id) ?? []) })) };
    });
  }
}

const marked = (cards: ShopCard[], top: string[]): ShopCard[] => cards.map((c) => (top.includes(c.id) ? { ...c, featured: true } : c));

/** The city of an account is typed: any of the three names of the one in the list. */
const inCity = (id: string) => Prisma.sql`EXISTS (SELECT 1 FROM list_entries e WHERE e.id = ${id}::uuid AND e.kind = 'CITY' AND lower(trim(u.city)) IN (lower(trim(e.name_en)), lower(trim(e.name_hi)), lower(trim(e.name_gu))))`;
/** It works in this area; one that chose no area of this city works in all of it. */
const inArea = (city: string, area: string) => {
  const own = Prisma.sql`SELECT 1 FROM vendor_areas a JOIN list_entries ae ON ae.id = a.area_id WHERE a.shop_id = s.id AND ae.hidden_at IS NULL AND ae.parent_id = ${city}::uuid`;
  return Prisma.sql`(NOT EXISTS (${own}) OR EXISTS (${own} AND ae.id = ${area}::uuid))`;
};
const CITY = { id: true, nameEn: true, nameHi: true, nameGu: true } as const;
/** Who does what of these kinds, every kind in an order of its own: another one every day (and for every `turn`), so nobody is always the first. */
const inTurn = (db: Db, who: DbActor, kinds: string[], most: number, turn: string, where: Prisma.Sql): Promise<{ id: string; kind: string }[]> =>
  db.$queryRaw`SELECT id, kind FROM (
    SELECT s.id, c.category_id AS kind, row_number() OVER (PARTITION BY c.category_id ORDER BY md5(s.id::text || current_date::text || ${turn}::text)) AS place
    FROM vendor_shops s JOIN users u ON u.id = s.user_id JOIN vendor_categories c ON c.shop_id = s.id JOIN list_entries k ON k.id = c.category_id
    WHERE ${mayShow(who)} AND k.hidden_at IS NULL AND k.id = ANY (${kinds}::uuid[]) AND ${where}
  ) AS found WHERE place <= ${most} ORDER BY place, array_position(${kinds}::uuid[], kind)`;

/** A test account that is open in this browser sees the test shops, everybody else the real ones; never both. */
const mayShow = (who: DbActor) => Prisma.sql`${PUBLIC_SHOP} AND ${OPEN_VENDOR} AND s.is_test = ${who.kind === 'member'}`;
const open = (who: DbActor) => Prisma.sql`FROM vendor_shops s JOIN users u ON u.id = s.user_id WHERE ${mayShow(who)}`;
