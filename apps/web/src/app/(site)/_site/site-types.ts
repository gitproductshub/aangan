import type { ListingFile, Names } from '../../app/_property/property-types';
import type { Around } from '../../app/_property/MapView';
import type { OpenLine } from '../../app/_find/find-types';
import type { ListingFields, PropertyForm } from '@aangan/validation';

/** Answers of GET /site/... (apps/api/src/site): never who the owner is or the exact place. */
type ListedBy = 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN';
export interface SiteLine extends Omit<OpenLine, 'saved' | 'mine' | 'away'> {
  /** The role of the one who put it up. */
  by: ListedBy | null;
}
export interface SiteType extends Names {
  id: string;
  form: PropertyForm;
}
export interface SiteHome {
  newest: SiteLine[];
  types: SiteType[];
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
  prices: { price: number; at: string }[];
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
/** GET /support/contact. */
export interface Contact {
  phone: string | null;
  whatsapp: string | null;
}
