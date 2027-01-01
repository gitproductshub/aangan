import type { FeatureKey, ListKind, PlanNumber, SiteFeatureKey, StaffRight, StaffScope } from '@aangan/validation';
import type { Names } from '../_property/property-types';
import type { AccountRole, AccountStatus } from '../../../lib/panel-nav';
import type { MemberRole } from './member-types';
import type { LimitName } from './watch-types';

/** Answers of apps/api/src/admin/control.controller.ts. */
export interface SecuritySettings {
  twoFactor: Record<MemberRole, boolean>;
  /** Customer: devices in all. The others: so many phones and so many computers. */
  devices: Record<MemberRole, number>;
}
export interface SecurityView extends SecuritySettings {
  /** How Aangan came, for "Reset to default". */
  defaults: SecuritySettings;
}
export interface AuditPerson {
  id: string;
  fullName: string;
  role: AccountRole;
}
type FactKind = 'text' | 'paidPlace' | 'broker' | 'plan' | 'planName' | 'planPrice' | 'planDays' | 'planOn' | 'planHas' | 'planLacks' | 'textOurs' | 'places' | 'homeNewest' | 'brand' | 'brandName' | 'agreement' | 'state' | 'days' | 'twoFactor' | 'devices' | 'demoOn' | 'demoStart' | 'demoDays' | 'loginDays' | 'provider' | 'version' | 'uses' | 'members' | 'staffRole' | 'scope' | 'rightOn' | 'rightOff' | 'rera' | 'shop' | 'entry' | 'switchPanel' | 'mapProvider' | 'payMethod' | 'upiId' | 'upiName' | 'payKeys' | 'bill' | 'banner' | 'ticket' | 'ticketState' | 'ticketPerson' | 'ticketKind' | 'ticketPriority' | 'ticketSent' | 'talkKind' | 'talkResult' | 'price' | 'corrected' | 'project' | 'paper' | 'complaint' | 'complaintEnd' | 'words' | 'newsOn' | 'newsOff' | 'kindOn' | 'kindOff' | 'answerDays' | 'wordOn' | 'wordOff' | 'shopName' | 'supportHours' | 'supportDays' | 'answerUrgent' | 'answerNormal' | 'closesAfter' | 'kindUrgent' | 'kindNormal' | 'kindClosed' | 'kindOpen' | 'supportPhone' | 'supportWhatsapp' | 'staffDays' | 'lateUp' | 'aanganLine' | 'privateData' | 'privateBrokers' | 'rules' | 'from' | 'until' | 'download' | 'lines';
export const EMERGENCIES = ['maintenance', 'readOnly', 'signup', 'listing', 'google', 'oldApps'] as const;
export type EmergencyName = (typeof EMERGENCIES)[number];
export interface AuditFact {
  /** `stop_google`: an emergency switch; `limit_login`: one of the limits (watch.names); `feature_diary`: a switch (features.names). */
  what: FactKind | `plan_${PlanNumber}` | `stop_${EmergencyName}` | `limit_${LimitName}` | `feature_${FeatureKey | SiteFeatureKey}`;
  role: string | null;
  from: string | null;
  to: string | null;
}
/** What "Who changed what" can show. */
export const GROUPS = ['all', 'members', 'demo', 'settings', 'tickets', 'payments', 'team', 'accounts'] as const;
export interface AuditRow {
  id: string;
  at: string;
  action: string;
  /** null = the server by itself. */
  by: AuditPerson | null;
  /** Whose account it was, when somebody else changed it. */
  on: AuditPerson | null;
  reason: string | null;
  facts: AuditFact[];
  /** "Put it back" is possible. */
  back?: true;
}
export interface TeamRow {
  id: string;
  fullName: string;
  email: string;
  open: boolean;
  twoFactorOn: boolean;
  lastSeenAt: string | null;
  createdAt: string;
  me: boolean;
  /** Staff: the staff role; null for a Super Admin. */
  roleId: string | null;
}
export interface StaffRole {
  id: string;
  /** A role of the PDF: its name comes from the language file and stays. */
  key: string | null;
  name: string;
  scope: StaffScope;
  rights: StaffRight[];
  people: number;
  /** How Aangan came with this role; null = a role he made himself. */
  standard: { scope: StaffScope; rights: StaffRight[] } | null;
}
/** Something a member asked for that Aangan answers with yes or no. */
export interface MemberRequest {
  id: string;
  fullName: string;
  role: AccountRole;
  status: AccountStatus;
  city: string | null;
  askedAt: string;
  otherAccount: boolean;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string | null;
}
export interface PhoneChangeRow extends MemberRequest {
  oldPhone: string;
  newPhone: string;
  /** null = still open. */
  approved: boolean | null;
}
export interface ReraRow extends MemberRequest {
  number: string;
  outcome: 'VERIFIED' | 'REFUSED' | 'REPLACED' | 'REMOVED' | null;
  canGiveAgain: boolean;
  /** Of a shop (Phase 8.4): its page, the number to call, what it does. */
  shop: { id: string; phone: string | null; categories: Names[] } | null;
}
/** Deleted accounts and data (Phase 10.7). */
export const DELETION_TABS = ['back', 'over', 'data', 'listings'] as const;
export type DeletionTab = (typeof DELETION_TABS)[number];
interface DeletionPerson {
  id: string;
  fullName: string;
  role: MemberRole;
  city: string | null;
  email: string;
}
export interface ClosedAccount extends DeletionPerson {
  closedAt: string;
  until: string;
  by: 'MEMBER' | 'DOUBLE' | 'AANGAN';
}
export interface DataAsk {
  id: string;
  at: string;
  member: DeletionPerson;
}
export interface TakenListing {
  id: string;
  title: string;
  owner: DeletionPerson;
  at: string;
  until: string;
  over: boolean;
}
export interface ListEntry {
  id: string;
  kind: ListKind;
  en: string;
  hi: string | null;
  gu: string | null;
  shown: boolean;
  areas: number;
}
