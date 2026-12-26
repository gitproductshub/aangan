import { buffer } from 'node:stream/consumers';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PropertyForm } from '@aangan/validation';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { fileKey } from '../files/file-links.js';
import { previewPhoto } from '../files/photo.js';
import { pageWhere } from '../listings/listing-life.js';
import { refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { type Near, nearOf, PUBLIC_FULL, PUBLIC_LINE, publicFull, type PublicFull, publicLine, type PublicLine } from '../listings/open-view.js';
import { type PropertyFilter, PropertySearch } from '../search/property-search.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';

/** Who put it up: only the role, never the person. */
type ListedBy = 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN';
export type SiteLine = PublicLine & { by: ListedBy | null };
export interface SiteType extends Names {
  id: string;
  form: PropertyForm;
}
export interface SiteHome {
  /** The newest open properties, to buy and on rent. */
  newest: SiteLine[];
  /** Kinds of property for the search box: Super Admin's list. */
  types: SiteType[];
}
/** Page "Properties": 20 at a time (V5-35), the kinds for its buttons, and the names of the place that was chosen. */
export interface SiteFound extends ListPage<SiteLine> {
  types: SiteType[];
  city: Names | null;
  area: Names | null;
}
/** The page of one property (Phase 4.4). */
export interface SiteProperty extends PublicFull {
  by: ListedBy | null;
  /** What it cost, the oldest first; empty as long as the price never changed. */
  prices: { price: number; at: string }[];
  /** "Similar properties". */
  like: SiteLine[];
}
/** What a property is called on the map. */
const PIN = ['id', 'purpose', 'typeId', 'form', 'type', 'area', 'city', 'bhk', 'price'] as const;
type SitePin = Pick<PublicLine, (typeof PIN)[number]>;
/** One place of the map: a circle of about 500 m, and the properties that are somewhere in it. */
interface SiteSpot extends Near {
  items: SitePin[];
}
export interface SiteMap {
  /** So many have a place on the map; the first 200 of them stand in `spots`. */
  placed: number;
  spots: SiteSpot[];
}
/** For the list of pages that Google reads. */
export interface SitePage {
  id: string;
  at: string;
}
export interface SitePlace extends Names {
  id: string;
}
/** Two rows of three on a computer, as in the locked design. */
const NEWEST = 6;
/** The list of kinds is short. */
const MOST_TYPES = 100;
const MOST_PLACES = 500;
const MOST_PINS = 200;
const MOST_PAGES = 10_000;
/** One row of the locked design. */
const LIKE = 3;
const MOST_PRICES = 6;

const PLACE = { id: true, nameEn: true, nameHi: true, nameGu: true } as const;

/** The public website (Part 4): open properties for somebody without a login. */
@Injectable()
export class SiteService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly search: PropertySearch,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
  ) {}

  home(who: DbActor): Promise<SiteHome> {
    return this.database.run(who, async (db) => ({ newest: await this.lines(db, await this.search.newest(db, NEWEST, new Date())), types: await this.types(db) }));
  }

  find(who: DbActor, filter: PropertyFilter, page: ListQuery): Promise<SiteFound> {
    return this.database.run(who, async (db) => {
      const found = await this.search.find(db, null, filter, page, new Date());
      const chosen = [filter.cityId, filter.areaId].filter((id) => id !== undefined);
      const places = chosen.length ? await db.listEntry.findMany({ where: { id: { in: chosen }, kind: { in: ['CITY', 'AREA'] }, hiddenAt: null }, select: PLACE }) : [];
      const nameOf = (id?: string) => {
        const row = places.find((p) => p.id === id);
        return row ? names(row) : null;
      };
      return { ...found, items: await this.lines(db, found.items.map((r) => r.id)), types: await this.types(db), city: nameOf(filter.cityId), area: nameOf(filter.areaId) };
    });
  }

  /** One property, open or sold not longer than 30 days ago (V3-6). */
  one(who: DbActor, id: string): Promise<SiteProperty> {
    return this.database.run(who, async (db) => {
      const now = new Date();
      const row = await db.listing.findFirst({ where: { id, ...pageWhere(now) }, ...PUBLIC_FULL });
      if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      const full = publicFull(this.config.hashSecret, row, now);
      const [by] = await db.$queryRaw<{ role: ListedBy }[]>`SELECT role FROM listings_by(ARRAY[${id}]::uuid[])`;
      const prices = await db.listingPrice.findMany({ where: { listingId: id, purpose: row.purpose }, orderBy: [{ at: 'desc' }, { id: 'desc' }], take: MOST_PRICES, select: { price: true, at: true } });
      const like = await this.search.like(db, { ...full, cityId: row.cityId }, LIKE, now);
      return { ...full, by: by?.role ?? null, prices: prices.length > 1 ? prices.reverse().map((p) => ({ price: Number(p.price), at: p.at.toISOString() })) : [], like: await this.lines(db, like) };
    });
  }

  /** Every open property, only where its page is and when it last changed: the sitemap of the live website (Phase 4.6). */
  pages(who: DbActor): Promise<SitePage[]> {
    return this.database.run(who, async (db) => {
      const rows = await db.listing.findMany({ where: { AND: [pageWhere(new Date()), { status: 'LIVE' }] }, orderBy: { id: 'desc' }, take: MOST_PAGES, select: { id: true, updatedAt: true } });
      return rows.map((r) => ({ id: r.id, at: r.updatedAt.toISOString() }));
    });
  }

  /** The cover as a JPEG, for the preview of a link that somebody sent around. */
  async preview(who: DbActor, id: string): Promise<Buffer> {
    const cover = await this.database.run(who, (db) => db.listing.findFirst({ where: { id, ...pageWhere(new Date()) }, select: { files: PUBLIC_LINE.files } }));
    const file = cover?.files[0] && (await this.storage?.get(fileKey(cover.files[0].id, 'big')));
    if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
    return previewPhoto(await buffer(file.body));
  }

  /** Map view (Phase 4.3): the same search; properties of one square of about 500 m stand together, never at their own place. */
  onMap(who: DbActor, filter: PropertyFilter): Promise<SiteMap> {
    const placed = { ...filter, placed: true } as const;
    return this.database.run(who, async (db) => {
      const now = new Date();
      const ids = await this.search.first(db, placed, MOST_PINS, now);
      const rows = ids.length ? await db.listing.findMany({ where: { id: { in: ids } }, select: { ...PUBLIC_LINE, lat: true, lng: true } }) : [];
      const spots = new Map<string, SiteSpot>();
      for (const id of ids) {
        const row = rows.find((r) => r.id === id);
        const near = row && nearOf(row);
        if (!near) continue;
        const key = `${near.lat} ${near.lng}`;
        const spot = spots.get(key) ?? { ...near, items: [] };
        const line = publicLine(this.config.hashSecret, row);
        spot.items.push(Object.fromEntries(PIN.map((field) => [field, line[field]])) as unknown as SitePin);
        spots.set(key, spot);
      }
      return { placed: ids.length < MOST_PINS ? ids.length : await this.search.countAny(db, [placed], now), spots: [...spots.values()] };
    });
  }

  /** The cities, or the areas of one: Super Admin's lists. */
  places(who: DbActor, cityId?: string): Promise<SitePlace[]> {
    return this.database.run(who, async (db) => {
      const where = cityId ? { kind: 'AREA', parentId: cityId, hiddenAt: null } : { kind: 'CITY', hiddenAt: null };
      const rows = await db.listEntry.findMany({ where, orderBy: { id: 'asc' }, take: MOST_PLACES, select: PLACE });
      return rows.map((e) => ({ id: e.id, ...names(e) }));
    });
  }

  private async types(db: Db): Promise<SiteType[]> {
    const rows = await db.listEntry.findMany({ where: { kind: 'PROPERTY', hiddenAt: null }, orderBy: { id: 'asc' }, take: MOST_TYPES, select: { id: true, nameEn: true, nameHi: true, nameGu: true, form: true } });
    return rows.map((e) => ({ id: e.id, ...names(e), form: (e.form ?? 'OTHER') as PropertyForm }));
  }

  /** The properties of these ids, in this order: two questions to the database, however many they are. */
  private async lines(db: Db, ids: string[]): Promise<SiteLine[]> {
    if (ids.length === 0) return [];
    const rows = await db.listing.findMany({ where: { id: { in: ids } }, select: PUBLIC_LINE });
    const by = await db.$queryRaw<{ id: string; role: ListedBy }[]>`SELECT id, role FROM listings_by(${ids}::uuid[])`;
    return ids.flatMap((id) => rows.filter((r) => r.id === id).map((r) => ({ ...publicLine(this.config.hashSecret, r), by: by.find((b) => b.id === id)?.role ?? null })));
  }
}
