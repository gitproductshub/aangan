import type { Names } from '../../app/_property/property-types';
import type { OpenLine } from '../../app/_find/find-types';
import type { PropertyForm } from '@aangan/validation';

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
/** GET /site/places. */
export interface SitePlace extends Names {
  id: string;
}
/** GET /support/contact. */
export interface Contact {
  phone: string | null;
  whatsapp: string | null;
}
