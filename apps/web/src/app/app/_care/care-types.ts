import type { EnquiryState, TalkResult, TicketCategory, TicketState } from '@aangan/validation';
import type { MemberListRow } from '../_admin/member-types';
import type { ListingLine } from '../_property/property-types';

/** Answers of apps/api/src/care. Phone and email are short for staff. */
export interface CareLine extends MemberListRow {
  phone: string | null;
  /** His office, shop or company. */
  business: string | null;
}
type CareListing = Pick<ListingLine, 'id' | 'purpose' | 'status' | 'type' | 'bhk' | 'area' | 'city' | 'price'>;
interface Part<T> {
  total: number;
  items: T[];
}
type Step = 'YES' | 'ADMIN' | null;
/** What this staff member may do for him now (Phase 9.6). ADMIN = only Super Admin; GIVEN = he got his free days. */
export interface CareHelp {
  logOut: boolean;
  google: boolean;
  open: Step;
  freeDays: 'YES' | 'GIVEN' | null;
  suspend: boolean;
  openAgain: Step;
  look: boolean;
  /** He may log in with a code by email: how his last one stands (never the code itself). */
  code: { sentAt: string | null; used: boolean; why: 'WRONG' | 'MANY' | null; waitUntil: string | null } | null;
}
export interface CareMemberFull extends CareLine {
  help: CareHelp | null;
  kinds: string[];
  teamRole: string | null;
  rera: string | null;
  shopChecked: boolean;
  demoTotalDays: number | null;
  demoEndsAt: string | null;
  twoFactorOn: boolean;
  devicesLoggedIn: number;
  lastSeenAt: string | null;
  mergedInto: { id: string; fullName: string } | null;
  listings: Part<CareListing>;
  enquiries: Part<{ id: string; listing: CareListing | null; name: string | null; status: EnquiryState; at: string }>;
  /** null = he works on no tickets. */
  tickets: Part<{ id: string; number: number; category: TicketCategory; status: TicketState; at: string }> | null;
}
export type TalkKind = 'NOTE' | 'CALL' | 'WHATSAPP';
export interface Talk {
  id: string;
  kind: TalkKind;
  result: TalkResult | null;
  words: string | null;
  /** "2027-01-04". */
  againOn: string | null;
  by: string | null;
  at: string;
}
