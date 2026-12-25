import type { ListingPurpose } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { type ListingFull, type ListingLine, type ListingStatus, nameIn, type Names, sizeText, titleOf } from '../_property/property-types';
import type { MemberRole } from './member-types';

/** Answers of GET /admin/listings, /admin/listings/:id and /admin/listings/numbers (apps/api/src/listings/admin-listings.service.ts). */
interface ListingOwner {
  id: string;
  fullName: string;
  email: string;
  role: MemberRole;
  city: string | null;
}
export interface AdminListingLine extends ListingLine {
  owner: ListingOwner;
}
export interface AdminListingFull extends ListingFull {
  owner: ListingOwner & { phone: string | null };
  approvedAt: string | null;
}
interface Counted {
  id: string;
  name: Names;
  n: number;
}
export interface ListingNumbers {
  counts: Record<ListingStatus, number>;
  total: number;
  purposes: Record<ListingPurpose, number>;
  fresh: number;
  oldestWaitingAt: string | null;
  types: Counted[];
  otherTypes: number;
  areas: Counted[];
  otherAreas: number;
  newest: AdminListingLine[];
}

/** What Super Admin sees; a draft is the member's own. */
export const SENT_STATES = ['WAITING', 'LIVE', 'HIDDEN', 'EXPIRED', 'REJECTED', 'SOLD'] as const satisfies ListingStatus[];
/** Super Admin's own colours: what waits is orange, what hides itself needs nothing from him. */
export const ADMIN_TONE: Record<ListingStatus, BadgeTone> = { DRAFT: 'off', WAITING: 'warn', LIVE: 'ok', HIDDEN: 'off', EXPIRED: 'off', REJECTED: 'bad', SOLD: 'info' };

/** "3 BHK Flat", "Shop, 250 sq ft". */
export const nameOf = (l: ListingLine, m: Messages, locale: Locale): string => [titleOf(l, m.property, locale), l.bhk || !l.size ? '' : sizeText(l.size, l.unit, m.property)].filter(Boolean).join(', ');
/** "Zanzarda Road · Sell". */
export const areaOf = (l: ListingLine, m: Messages, locale: Locale): string => [l.area ?? l.city].flatMap((e) => (e ? [nameIn(e, locale)] : [])).concat(m.listings.purpose[l.purpose]).join(' · ');
