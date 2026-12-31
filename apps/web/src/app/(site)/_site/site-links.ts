import { EVENT_KINDS, type EventKind, type Furnishing, FURNISHINGS, isRupees, LIMITS, type ListingPurpose, NEAR_KM, type Possession, POSSESSIONS, PROJECT_TYPES, type ProjectType, SEARCH_BHK, SEARCH_SORTS, type SearchSort, type Tenant, TENANTS, type Zone, ZONES } from '@aangan/validation';

/** "List property free" and "I want to sell": straight to it, or first a free account. */
export const listPath = (loggedIn: boolean): string => (loggedIn ? '/app/listings/add' : '/register');

/** Budgets of the search box, in rupees: [from, to]; the words are in the language files, in this order. */
export const BUDGETS: Record<ListingPurpose, readonly (readonly [number | null, number | null])[]> = {
  SELL: [[null, null], [null, 5_000_000], [5_000_000, 10_000_000], [10_000_000, null]],
  RENT: [[null, null], [null, 10_000], [10_000, 25_000], [25_000, null]],
};

/** "More filters": what is asked beside kind, place and budget. */
export interface SiteMore {
  bhk?: number;
  furnishing?: Furnishing;
  tenants?: Tenant;
  possession?: Possession;
  zone?: Zone;
  road?: true;
}
/** Everything a search asks for. It lives in the address of the page, so Back, a reload and a shared link show the same. */
export interface SiteSearch {
  purpose: ListingPurpose;
  q?: string;
  type?: string;
  city?: string;
  area?: string;
  min?: number;
  max?: number;
  more?: SiteMore;
  /** "Near me", so many km. The place itself is never in the address of the page. */
  near?: number;
  sort?: SearchSort;
  /** Shown on the map (Phase 4.3). */
  map?: true;
}
/** Which page: its number is only for the eye; the list goes on from the property that was last (`after`) or first (`before`). */
export interface SitePage {
  page?: number;
  after?: string;
  before?: string;
}
export const NEAR_START = 10;

const write = (path: string, all: Record<string, string | number | null | undefined>): string =>
  `${path}?${new URLSearchParams(Object.entries(all).flatMap(([key, value]) => (value ? [[key, String(value)]] : [])))}`;

/** The address of a search: only what was chosen. */
export function searchPath({ purpose, q, type, city, area, min, max, more = {}, near, sort, map }: SiteSearch, { page, after, before }: SitePage = {}): string {
  const { tenants, road, ...rest } = more;
  return write('/properties', { for: purpose, q, type, city, area, min, max, ...rest, tenant: tenants, road: road && '1', near: near === NEAR_START ? '1' : near, sort: sort === 'NEW' ? null : sort, view: map && 'map', page, after, before });
}

/** Directory: one tab, and a page of it. */
export const DIRECTORY_TABS = ['builders', 'brokers', 'vendors'] as const;
export type DirectoryTab = (typeof DIRECTORY_TABS)[number];
/** What a vendor does, and in which city. */
export interface VendorFilter {
  kind?: string;
  city?: string;
}
export const directoryPath = (tab: DirectoryTab, { page, after, before }: SitePage = {}, { kind, city }: VendorFilter = {}): string => write('/directory', { show: tab, kind, city, page, after, before });
/** The question to the API for one tab. */
export const peoplePath = (tab: DirectoryTab, { after, before }: SitePage = {}, { kind, city }: VendorFilter = {}): string => write(`/site/${tab}`, { category: kind, city, cursor: after ?? before, back: before && !after ? '1' : null });
/** The Directory opens with the builders, as in the locked design (Phase 6.1). */
export function readDirectory(params: Params): { tab: DirectoryTab; at: SitePage; filter: VendorFilter } {
  const tab = DIRECTORY_TABS.find((name) => name === params.show) ?? 'builders';
  const { search, at } = readSearch({ ...params, type: params.kind });
  return { tab, at, filter: tab === 'vendors' ? { kind: search.type, city: search.city } : {} };
}

/** Township and plotting (Phase 7.4): the projects of developers, all or of one type. */
export const townPath = (type?: ProjectType, { page, after, before }: SitePage = {}): string => write('/projects', { type, page, after, before }).replace(/\?$/, '');
export const townsPath = (type?: ProjectType, { after, before }: SitePage = {}): string => write('/site/projects', { type, cursor: after ?? before, back: before && !after ? '1' : null });
export const readTown = (params: Params): { type: ProjectType | undefined; at: SitePage } => ({ type: PROJECT_TYPES.find((type) => type === params.type), at: readSearch(params).at });

/** Offers, expos and seminars (Phase 10.13), all or of one kind. */
export const eventsPath = (kind?: EventKind, { page, after, before }: SitePage = {}): string => write('/events', { kind, page, after, before }).replace(/\?$/, '');
export const eventsAsk = (kind?: EventKind, { after, before }: SitePage = {}): string => write('/site/events', { kind, cursor: after ?? before, back: before && !after ? '1' : null });
export const readEventsAddress = (params: Params): { kind: EventKind | undefined; at: SitePage } => ({ kind: EVENT_KINDS.find((kind) => kind === params.kind), at: readSearch(params).at });

/** The question to the API. `here`: the place of the phone, rounded to about 100 m; without it "near me" does not count yet. */
export function foundPath({ purpose, q, type, city, area, min, max, more = {}, near, sort }: SiteSearch, { after, before }: SitePage = {}, here: { lat: number; lng: number } | null = null): string {
  const { tenants, road, ...rest } = more;
  const place = near && here ? { ...here, km: near } : { cityId: city, areaId: area };
  const order = sort ?? (near && here ? 'NEAR' : null);
  return write('/site/properties', { purpose, q, typeId: type, ...place, min, max, ...rest, tenant: tenants, road: road && '1', sort: order === 'NEW' || (order === 'NEAR' && !(near && here)) ? null : order, cursor: after ?? before, back: before && !after ? '1' : null });
}

/** The same question for the map. */
export const mapPath = (search: SiteSearch, here: { lat: number; lng: number } | null = null): string => foundPath(search, {}, here).replace('/properties', '/map');

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Params = Record<string, string | string[] | undefined>;
/** Reads the address of the page. What is not one of our own values is left out: a wrong address shows the search without it. */
export function readSearch(params: Params): { search: SiteSearch; at: SitePage } {
  const one = (key: string): string | undefined => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  };
  const id = (key: string) => (UUID.test(one(key) ?? '') ? one(key) : undefined);
  const among = <T extends string | number>(key: string, list: readonly T[]) => list.find((v) => String(v) === one(key));
  const rupees = (key: string) => (isRupees(Number(one(key))) && Number(one(key)) > 0 ? Number(one(key)) : undefined);
  const more: SiteMore = { bhk: among('bhk', SEARCH_BHK), furnishing: among('furnishing', FURNISHINGS), tenants: among('tenant', TENANTS), possession: among('possession', POSSESSIONS), zone: among('zone', ZONES), road: one('road') === '1' ? true : undefined };
  const page = Number(one('page'));
  const [after, before] = [id('after'), id('before')];
  return {
    search: {
      purpose: among('for', ['SELL', 'RENT'] as const) ?? 'SELL',
      q: one('q')?.slice(0, LIMITS.search),
      type: id('type'),
      city: id('city'),
      area: id('area'),
      min: rupees('min'),
      max: rupees('max'),
      more: Object.fromEntries(Object.entries(more).filter(([, value]) => value !== undefined)),
      near: one('near') === '1' ? NEAR_START : among('near', NEAR_KM),
      sort: among('sort', SEARCH_SORTS),
      map: one('view') === 'map' ? true : undefined,
    },
    at: (after || before) && Number.isInteger(page) && page > 1 && page < 1_000_000 ? { page, after, before } : {},
  };
}
