import type { Furnishing, ListingPurpose, Possession, PropertyForm, SearchSort, Tenant, Zone } from '@aangan/validation';
import type { ListPage, ListQuery } from '../common/list-page.js';
import type { Db } from '../database/database.service.js';

/** What a member looks for (P5 Kharidna, Rent; Phase 3.6). */
export interface PropertyFilter {
  /** Left out = to buy and on rent. */
  purpose?: ListingPurpose;
  /** In the Broker Network instead of on the website, what came last first. */
  network?: true;
  /** Words of the place: an area, a road, a city; or the kind of property. */
  q?: string;
  cityId?: string;
  areaId?: string;
  typeId?: string;
  /** Only these kinds (a developer looks for land; Phase 7.8). */
  forms?: readonly PropertyForm[];
  /** Rupees; on rent: a month. */
  min?: number;
  max?: number;
  /** The last one means "or more" (SEARCH_BHK). */
  bhk?: number;
  furnishing?: Furnishing;
  tenant?: Tenant;
  possession?: Possession;
  zone?: Zone;
  /** Only with a road up to the farm. */
  road?: boolean;
  /** "Near me" (Common p4; Phase 3.10): at most so many km from here. */
  near?: Near;
  /** Only those that have a place on the map. */
  placed?: true;
  /** Up since then. */
  since?: Date;
  /** Not the ones of this member. */
  othersThan?: string;
  /** NEAR only counts with `near`. */
  sort?: SearchSort;
}
export interface Near {
  lat: number;
  lng: number;
  km: number;
}
/** The property others are compared with. */
export interface Likeness {
  id: string;
  purpose: ListingPurpose;
  typeId: string | null;
  cityId: string | null;
  price: number | null;
}

/**
 * Finds open properties; answers only which ones, in their order. Like `SearchService` (SCALE-PLAN 4): now PostgreSQL answers, a search
 * engine later is one more class here. `db` belongs to a request of the market (DbActor `market`), so the database decides again what is open.
 */
export abstract class PropertySearch {
  abstract find(db: Db, role: string | null, filter: PropertyFilter, page: ListQuery, now: Date): Promise<ListPage<{ id: string }>>;
  /** How many open properties each of these finds, in one question however many they are. */
  abstract count(db: Db, wanted: readonly { id: string; filter: PropertyFilter }[], now: Date): Promise<Map<string, number>>;
  /** How many fit at least one of these. */
  abstract countAny(db: Db, wanted: readonly PropertyFilter[], now: Date): Promise<number>;
  /** The first few in their order. */
  abstract first(db: Db, filter: PropertyFilter, most: number, now: Date): Promise<string[]>;
  /** The newest of all, to buy and on rent (start page of the website). */
  abstract newest(db: Db, most: number, now: Date): Promise<string[]>;
  /** The nearest in kind and price in the same city, the best first. */
  abstract like(db: Db, one: Likeness, most: number, now: Date): Promise<string[]>;
}
