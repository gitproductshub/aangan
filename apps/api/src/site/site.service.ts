import { Inject, Injectable } from '@nestjs/common';
import type { PropertyForm } from '@aangan/validation';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { type Names, names } from '../listings/listing-view.js';
import { PUBLIC_LINE, publicLine, type PublicLine } from '../listings/open-view.js';
import { type PropertyFilter, PropertySearch } from '../search/property-search.js';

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
export interface SitePlace extends Names {
  id: string;
}
/** Two rows of three on a computer, as in the locked design. */
const NEWEST = 6;
/** The list of kinds is short. */
const MOST_TYPES = 100;
const MOST_PLACES = 500;

const PLACE = { id: true, nameEn: true, nameHi: true, nameGu: true } as const;

/** The public website (Part 4): open properties for somebody without a login. */
@Injectable()
export class SiteService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly search: PropertySearch,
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
