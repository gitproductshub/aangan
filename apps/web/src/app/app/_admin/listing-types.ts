import type { AgreementKind, AgreementState, Terms } from '../_agreement/agreement-types';
import type { ListingPurpose, ReportReason } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import { fill, type Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { rupees } from '../../../lib/money';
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
  /** Open reports of members (Phase 3.8). */
  reports: number;
}
interface AdminReport {
  id: string;
  reason: ReportReason;
  note: string | null;
  at: string;
  by: ListingOwner;
}
export interface AdminListingFull extends ListingFull {
  /** With which brokers it was or is, the newest first (Phase 3.9). */
  /** Which broker registered a customer for it, the first one first; never which customer. */
  claims: { id: string; by: string; at: string }[];
  agreements: { id: string; number: string; kind: AgreementKind; state: AgreementState; terms: Terms | null; at: string; validUntil: string | null; from: string; to: string }[];
  owner: ListingOwner & { phone: string | null };
  approvedAt: string | null;
  /** So many photos the owner may have (his plan, Phase 11.1). */
  photosMost: number;
  /** Of a test account (Phase 2.9). */
  test: boolean;
  reports: AdminReport[];
}
interface Counted {
  id: string;
  name: Names;
  n: number;
}
export interface ListingNumbers {
  counts: Record<ListingStatus, number>;
  total: number;
  /** Properties with open reports. */
  reported: number;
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
export const SENT_STATES = ['WAITING', 'LIVE', 'HIDDEN', 'EXPIRED', 'HELD', 'REJECTED', 'SOLD'] as const satisfies ListingStatus[];
/** Super Admin's own colours: what waits is orange, what hides itself needs nothing from him. */
export const ADMIN_TONE: Record<ListingStatus, BadgeTone> = { DRAFT: 'off', WAITING: 'warn', LIVE: 'ok', HIDDEN: 'off', EXPIRED: 'off', HELD: 'bad', REJECTED: 'bad', SOLD: 'info' };

/** "3 BHK Flat", "Shop, 250 sq ft". */
export const nameOf = (l: ListingLine, m: Messages, locale: Locale): string => [titleOf(l, m.property, locale), l.bhk || !l.size ? '' : sizeText(l.size, l.unit, m.property)].filter(Boolean).join(', ');
/** How it stands; one that was on rent is "Rented". */
export const stateText = (l: Pick<ListingLine, 'status' | 'purpose'>, m: Messages): string => (l.status === 'SOLD' && l.purpose === 'RENT' ? m.listings.rentedOn : m.listings.state[l.status]);
/** The whole number: "₹45,00,000", on rent "₹12,000 a month". */
export const fullPrice = (l: Pick<ListingLine, 'price' | 'purpose'>, m: Messages): string => (!l.price ? '—' : l.purpose === 'RENT' ? fill(m.property.aMonth, { p: rupees(l.price) }) : rupees(l.price));
/** "Zanzarda Road · Sell". */
export const areaOf = (l: ListingLine, m: Messages, locale: Locale): string => [l.area ?? l.city].flatMap((e) => (e ? [nameIn(e, locale)] : [])).concat(m.listings.purpose[l.purpose]).join(' · ');
