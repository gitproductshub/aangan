import type { ListingLine, Names } from '../_property/property-types';
import type { ProjectLine } from '../_projects/project-types';
import type { AdminProjectLine } from './project-types';

export const FEATURED_TABS = ['now', 'asked', 'over'] as const;
export type FeaturedTab = (typeof FEATURED_TABS)[number];
/** The last tab of the screen: banners and events that members asked for (Phase 11.9). */
export type FeaturedShow = FeaturedTab | 'ads';
export const FEATURED_OF = ['property', 'project'] as const;
export type FeaturedOf = (typeof FEATURED_OF)[number];

/** A property or a project that can be Featured. */
export interface AnySpot {
  listing: ListingLine | null;
  project: AdminProjectLine | null;
  owner: { fullName: string };
}
interface Spot {
  id: string;
  /** One property, one project, or a shop / a broker; the other ones are null. */
  listing: ListingLine | null;
  project: ProjectLine | null;
  person: { of: 'SHOP' | 'BROKER'; name: string; city: string | null; photo: string | null } | null;
  owner: { id: string; fullName: string; role: 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN'; company: string | null };
  /** Visitors can see it now. */
  open: boolean;
}
/** GET /admin/featured?tab=now|over (apps/api/src/featured/featured.service.ts). */
export interface FeaturedSpot extends Spot {
  until: string;
  since: string;
  /** The member paid for it; `checked` = his payment is still looked at. */
  paid: boolean;
  checked: boolean;
}
/** GET /admin/featured/asked: what support handed on. */
export interface FeaturedAsked extends Spot {
  ticket: number;
  at: string;
  words: string | null;
  there: boolean;
}

/** GET /admin/ads (apps/api/src/places/ads.service.ts): a banner or an event that a member asked for. */
export const AD_TABS = ['asked', 'yes'] as const;
export type AdTab = (typeof AD_TABS)[number];
export interface AdRow {
  id: string;
  of: 'BANNER' | 'EVENT';
  kind: string;
  title: string;
  text: string | null;
  by: string | null;
  city: Names | null;
  place: string | null;
  price: string | null;
  startsAt: string | null;
  endsAt: string | null;
  link: string | null;
  photo: { big: string; small: string } | null;
  askedAt: string;
  owner: Spot['owner'];
  /** Paid until then; null = not paid yet. */
  until: string | null;
  checked: boolean;
}
