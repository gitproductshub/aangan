import type { ListingLine } from '../_property/property-types';
import type { ProjectLine } from '../_projects/project-types';
import type { AdminProjectLine } from './project-types';

export const FEATURED_TABS = ['now', 'asked', 'over'] as const;
export type FeaturedTab = (typeof FEATURED_TABS)[number];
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
  /** One property or one project; the other one is null. */
  listing: ListingLine | null;
  project: ProjectLine | null;
  owner: { id: string; fullName: string; role: 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN'; company: string | null };
  /** Visitors can see it now. */
  open: boolean;
}
/** GET /admin/featured?tab=now|over (apps/api/src/featured/featured.service.ts). */
export interface FeaturedSpot extends Spot {
  until: string;
  since: string;
}
/** GET /admin/featured/asked: what support handed on. */
export interface FeaturedAsked extends Spot {
  ticket: number;
  at: string;
  words: string | null;
  there: boolean;
}
