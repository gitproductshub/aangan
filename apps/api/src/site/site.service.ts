import { buffer } from 'node:stream/consumers';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type BannerKind, LIMITS, type PropertyForm } from '@aangan/validation';
import { SiteHomeService } from './site-home.service.js';
import type { EventLine } from '../events/event-view.js';
import { SiteEventsService } from '../events/site-events.service.js';
import { nowWhere, todays } from '../featured/featured-now.js';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { fileKey, fileLink } from '../files/file-links.js';
import { previewPhoto } from '../files/photo.js';
import { pageWhere } from '../listings/listing-life.js';
import { refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { type Listed, type PriceStep, pricesOf, withListedBy } from '../listings/open-more.js';
import { type Near, nearOf, PUBLIC_FULL, PUBLIC_LINE, publicFull, type PublicFull, publicLine, type PublicLine } from '../listings/open-view.js';
import { type PropertyFilter, PropertySearch } from '../search/property-search.js';
import { type SiteProjectLine, SiteProjectsService } from './site-projects.service.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';

/** `by`: who put it up, only the role, never the person. */
export type SiteLine = PublicLine & Listed;
export interface SiteType extends Names {
  id: string;
  form: PropertyForm;
}
/** One ad on top of the Home page (Phase 7.11): what Super Admin wrote. */
export interface SiteAd {
  id: string;
  kind: BannerKind;
  title: string;
  line: string | null;
  by: string | null;
  place: string | null;
  price: string | null;
  link: string;
  photo: { big: string; small: string };
}
export type SiteFeatured = { property: SiteLine; project: null } | { property: null; project: SiteProjectLine };
export interface SiteHome {
  /** In Super Admin's order; empty = only our own "Advertise your property here". */
  ads: SiteAd[];
  /** Chosen by Super Admin, a few of them every day (Phase 10.13); empty = the part is not there. */
  featured: SiteFeatured[];
  /** Offers, expos and seminars: the next ones. */
  events: EventLine[];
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
export interface SiteProperty extends PublicFull, Listed {
  /** What it cost, the oldest first; empty as long as the price never changed. */
  prices: PriceStep[];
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
/** The list of kinds is short. */
const MOST_TYPES = 100;
const MOST_PLACES = 500;
const MOST_PINS = 200;
const MOST_PAGES = 10_000;
/** One row of the locked design. */
const LIKE = 3;
/** Two rows of it. */
const FEATURED = 6;
/** More than these at the same time are too many for one page; the newest count. */
const MOST_FEATURED = 200;

const PLACE = { id: true, nameEn: true, nameHi: true, nameGu: true } as const;

/** The public website (Part 4): open properties for somebody without a login. */
@Injectable()
export class SiteService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly search: PropertySearch,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly start: SiteHomeService,
    private readonly events: SiteEventsService,
    private readonly projects: SiteProjectsService,
  ) {}

  /** `off`: pages Super Admin switched off, so nothing here leads to them. */
  async home(who: DbActor, off: { projects: boolean; events: boolean }): Promise<SiteHome> {
    const many = await this.start.newest();
    const { spots, ...home } = await this.database.run(who, async (db) => ({
      ads: await this.ads(db),
      spots: await this.spots(db),
      events: off.events ? [] : await this.events.next(db),
      newest: many ? await this.lines(db, await this.search.newest(db, many, new Date())) : [],
      types: await this.types(db),
    }));
    return { ...home, featured: await this.featured(who, spots, off.projects) };
  }

  /** What stands under "Featured" now: open properties, and projects that are looked at below. */
  private async spots(db: Db): Promise<{ property: string | null; project: string | null }[]> {
    const rows = await db.featuredSpot.findMany({ where: { ...nowWhere(), OR: [{ projectId: { not: null } }, { listing: { is: { AND: [pageWhere(new Date()), { status: 'LIVE' }] } } }] }, orderBy: { id: 'desc' }, take: MOST_FEATURED, select: { listingId: true, projectId: true } });
    return rows.map((r) => ({ property: r.listingId, project: r.projectId }));
  }

  private async featured(who: DbActor, spots: { property: string | null; project: string | null }[], noProjects: boolean): Promise<SiteFeatured[]> {
    const ids = spots.flatMap((s) => (s.project ? [s.project] : []));
    const projects = ids.length && !noProjects ? await this.projects.among(who, ids) : [];
    const open = todays([...spots.flatMap((s) => (s.property ? [s.property] : [])), ...projects.map((p) => p.id)], FEATURED);
    const lines = open.length > 0 ? await this.database.run(who, (db) => this.lines(db, open.filter((id) => !projects.some((p) => p.id === id)))) : [];
    return open.flatMap((id): SiteFeatured[] => {
      const project = projects.find((p) => p.id === id);
      const property = lines.find((l) => l.id === id);
      return project ? [{ property: null, project }] : property ? [{ property, project: null }] : [];
    });
  }

  private async ads(db: Db): Promise<SiteAd[]> {
    const up = { shown: true, photoId: { not: null }, deletedAt: null };
    // Those that members pay for stand first, every day in another order (Phase 11.9); which of them run, the database says.
    const paid = await db.siteBanner.findMany({ where: { ...up, ownerId: { not: null }, ask: 'YES', paidUntil: { gt: new Date() } }, orderBy: { id: 'asc' } });
    const own = await db.siteBanner.findMany({ where: { ...up, ownerId: null }, orderBy: [{ position: 'asc' }, { id: 'asc' }], take: LIMITS.banners });
    const rows = [...todays(paid.map((b) => b.id), paid.length).flatMap((id) => paid.filter((b) => b.id === id)), ...own];
    const link = (id: string, size: 'big' | 'small') => fileLink(this.config.hashSecret, id, size);
    return rows.flatMap(({ id, kind, title, line, byName, place, price, link: to, photoId }) => (photoId ? [{ id, kind: kind as BannerKind, title, line, by: byName, place, price, link: to, photo: { big: link(photoId, 'big'), small: link(photoId, 'small') } }] : []));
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
      const [listed] = await withListedBy(db, [full]);
      const prices = await pricesOf(db, id, full.purpose);
      const like = await this.search.like(db, { ...full, cityId: row.cityId }, LIKE, now);
      return { ...full, by: listed?.by ?? null, prices, like: await this.lines(db, like) };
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
    return withListedBy(db, ids.flatMap((id) => rows.filter((r) => r.id === id).map((r) => publicLine(this.config.hashSecret, r))));
  }
}
