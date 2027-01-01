import type { ShopCard, ShopFile, ShopHours, ShopService, ShopStars } from '../../../components/vendor/shop-look';
import type { ListingFile, Names, PriceStep } from '../../app/_property/property-types';
import type { Around } from '../../app/_property/MapView';
import type { OpenLine } from '../../app/_find/find-types';
import type { BrokerCard } from '../../../components/broker/BrokerFace';
import type { CompanyCard } from '../../../components/company/CompanyHead';
import type { LookedProject, ProjectTileLine } from '../../../components/project/project-look';
import type { BannerKind, EventKind, ListingFields, Pin, PropertyForm } from '@aangan/validation';

/** Answers of GET /site/... (apps/api/src/site): never who the owner is or the exact place. */
export type SiteLine = Omit<OpenLine, 'saved' | 'mine' | 'away'>;
export interface SiteType extends Names {
  id: string;
  form: PropertyForm;
}
/** One ad on top of Home (Phase 7.11), as Super Admin wrote it. */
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
export interface SiteHome {
  ads: SiteAd[];
  /** What Super Admin put first (Phase 10.13): a property or a project each. */
  featured: { property: SiteLine | null; project: ProjectTileLine | null }[];
  newest: SiteLine[];
  /** The next three. */
  events: EventLine[];
  types: SiteType[];
}
/** One event on its card (apps/api/src/events/event-view.ts). */
export interface EventLine {
  id: string;
  kind: EventKind;
  title: Names;
  by: string | null;
  /** null = everywhere. */
  city: Names | null;
  place: string | null;
  startsAt: string;
  endsAt: string;
  photo: { big: string; small: string } | null;
}
/** GET /site/events/:id. */
export interface EventFull extends EventLine {
  about: Names;
  link: string | null;
}
/** GET /site/events. */
export interface SiteEvents {
  items: EventLine[];
  nextCursor: string | null;
  total: number;
}
/** GET /site/properties: 20 at a time. */
export interface SiteFound {
  items: SiteLine[];
  nextCursor: string | null;
  total: number;
  types: SiteType[];
  /** Names of the place that was chosen. */
  city: Names | null;
  area: Names | null;
}
/** GET /site/properties/:id (Phase 4.4). */
export interface SiteProperty extends SiteLine, Omit<ListingFields, 'typeId' | 'cityId' | 'areaId' | 'areaText' | 'address' | 'survey' | 'purpose' | 'pin' | keyof SiteLine> {
  files: ListingFile[];
  near: Around | null;
  /** The oldest first; empty as long as the price never changed. */
  prices: PriceStep[];
  like: SiteLine[];
}
/** One property on the map. */
export type SitePin = Pick<SiteLine, 'id' | 'purpose' | 'typeId' | 'form' | 'type' | 'area' | 'city' | 'bhk' | 'price'>;
/** Somewhere in this circle. */
export interface SiteSpot {
  lat: number;
  lng: number;
  metres: number;
  items: SitePin[];
}
/** GET /site/map: 200 at most; `placed` = so many have a place on the map. */
export interface SiteMapAnswer {
  placed: number;
  spots: SiteSpot[];
}
/** GET /site/places. */
export interface SitePlace extends Names {
  id: string;
}
/** GET /site/brokers: 20 at a time; the id is the one of the public page (Phase 5.1). */
interface SiteBroker extends BrokerCard {
  id: string;
  /** He paid for a place on top (Phase 11.9). */
  featured?: boolean;
}
export interface SiteBrokers {
  items: SiteBroker[];
  nextCursor: string | null;
  total: number;
}
/** GET /site/brokers/:id. */
export interface SiteBrokerPage extends SiteBroker {
  address: string | null;
  picture: string | null;
}
/** GET /site/builders: 20 at a time (Phase 6.1). */
export interface SiteBuilders {
  items: CompanyCard[];
  nextCursor: string | null;
  total: number;
}
/** GET /site/builders/:id. */
export interface SiteBuilderPage extends CompanyCard {
  about: string | null;
  address: string | null;
  picture: string | null;
  banner: string | null;
  /** So many units of them are sold (V3-6). */
  sold: number;
  /** Its projects that are up. */
  list: ProjectTileLine[];
}
/** GET /site/vendors: 20 at a time, with what can be chosen above the list (Phase 8.1). */
export interface SiteVendors {
  items: ShopCard[];
  nextCursor: string | null;
  total: number;
  categories: SitePlace[];
}
/** GET /site/vendors/:id. */
export interface SiteVendorPage extends ShopCard, ShopHours {
  address: string | null;
  /** On the map, when the vendor put it there (Phase 8.3). */
  pin: Pin | null;
  picture: string | null;
  services: ShopService[];
  files: ShopFile[];
  /** What customers say (Phase 8.4). */
  reviews: ShopStars;
}
/** GET /site/projects: township and plotting (Phase 7.4). */
export interface SiteTowns {
  items: ProjectTileLine[];
  nextCursor: string | null;
  total: number;
}
/** GET /site/projects/:id (Phase 6.3). */
export interface SiteProject extends LookedProject, Pick<ProjectTileLine, 'cover'> {
  company: CompanyCard;
  /** So many PDFs; they open after the login (GET /site/projects/:id/brochures). */
  brochures: number;
}
