import { failText } from '../_property/property-errors';
import { fill } from '../../../i18n/config';
import { otpErrorText } from '../../../lib/otp-errors';
import type { Messages } from '../../../i18n/messages';
import type { BadgeTone } from '../../../components/Chip';
import type { ApiResult } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import type { CustomerKind, PlanTerms, TeamRole } from '@aangan/validation';
import type { AccountStatus } from '../../../lib/panel-nav';

/** Answers of apps/api/src/admin/members.controller.ts. */
export type MemberRole = 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR';
export const MEMBER_ROLES: MemberRole[] = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'];
export type StateFilter = AccountStatus | 'HELD';
const MEMBER_STATES: AccountStatus[] = ['PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED', 'SUSPENDED', 'BLOCKED', 'CLOSED'];
export const STATE_FILTERS: StateFilter[] = [...MEMBER_STATES, 'HELD'];

export interface MemberRow {
  id: string;
  fullName: string;
  role: MemberRole;
  status: AccountStatus;
  city: string | null;
  createdAt: string;
  demoDaysLeft: number | null;
  /** Suspended for some days: when it opens by itself; null = until Super Admin opens it, or not suspended. */
  suspendedUntil: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  flags: string[];
  rejected: boolean;
}
/** A row of the Members list: the full email (nothing is hidden from Super Admin, owner rule 24/12/2026). */
export interface MemberListRow extends MemberRow {
  email: string;
}
export interface MembersSummary {
  total: number;
  newThisWeek: number;
  waiting: number;
  flagged: number;
  oldestWaitingAt: string | null;
  active: number;
  held: number;
  roles: Record<MemberRole, number>;
}
export interface ApprovalsSummary {
  total: number;
  roles: Record<MemberRole, number>;
}
/** A row of the approval queue. `demoDays`: null when the role has no demo. */
export interface WaitingRow extends MemberListRow {
  demoDays: number | null;
}
/** A device the member is logged in on now. */
export interface MemberDevice {
  id: string;
  kind: 'PHONE' | 'COMPUTER';
  label: string;
  lastSeenAt: string;
}
/** An email the member changed away from, still reserved for this account. */
export interface OldEmail {
  changeId: string;
  email: string;
  changedAt: string;
}
export interface MemberDetail extends MemberRow {
  demoDays: number | null;
  email: string;
  phone: string | null;
  rera: { verified: string | null; waiting: string | null };
  /** Somebody of a builder's team (Phase 6.4). */
  team: { ownerId: string; company: string | null; role: TeamRole } | null;
  /** A customer: what they came for. */
  kinds: CustomerKind[];
  /** The plan he has, or the last one he had (Phase 11.8). */
  plan: { name: PlanTerms['name']; until: string } | null;
  demoTotalDays: number | null;
  demoEndsAt: string | null;
  twoFactorOn: boolean;
  devicesLoggedIn: number;
  devices: MemberDevice[];
  lastSeenAt: string | null;
  oldEmails: OldEmail[];
  mergedInto: { id: string; fullName: string } | null;
  /** `gone`: deleted for good; only the record is left. */
  closed: { at: string; until: string; by: 'MEMBER' | 'DOUBLE' | 'AANGAN'; gone: string | null } | null;
  history: { action: string; at: string; reason: string | null }[];
}

export const STATE_TONE: Record<AccountStatus, BadgeTone> = {
  PENDING: 'warn',
  DEMO: 'info',
  ACTIVE: 'ok',
  DEMO_EXPIRED: 'warn',
  SUSPENDED: 'bad',
  BLOCKED: 'bad',
  CLOSED: 'off',
};

const amount = (n: number, unit: 'day' | 'hour' | 'minute', locale: string) => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(n);
/** "5 days" in the page language, with the right word for one day. */
export const days = (n: number, locale: string) => amount(n, 'day', locale);

export function stateLabel(t: Messages['admin'], m: MemberRow, locale: string): string {
  if (m.rejected) return t.rejected;
  if (m.status === 'DEMO' && m.demoDaysLeft !== null) return fill(t.demoLeft, { d: days(m.demoDaysLeft, locale) });
  if (m.status === 'SUSPENDED' && m.suspendedUntil) return fill(t.suspendedTill, { d: dateText(m.suspendedUntil) });
  return t.state[m.status];
}

/** In the approval queue: Super Admin has not said yes or no yet. */
export const isWaiting = (m: MemberRow) => m.status === 'PENDING' && !m.rejected;

/** "Today, 9:42 AM" or "18/12/2026". */
export function joinedText(t: Messages['admin'], iso: string): string {
  return new Date(iso).toDateString() === new Date().toDateString() ? `${t.today}, ${timeText(iso)}` : dateText(iso);
}

/** "Today", "Yesterday" or "20/12/2026". */
export function dayText(t: Messages['admin'], iso: string): string {
  const day = new Date(iso).toDateString();
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return day === now.toDateString() ? t.today : day === yesterday.toDateString() ? t.yesterday : dateText(iso);
}

/** "Today, 9:42 AM", "Yesterday, 5:20 PM" or "20/12/2026, 11:05 AM". */
export const whenText = (t: Messages['admin'], iso: string) => `${dayText(t, iso)}, ${timeText(iso)}`;

/** How long someone waits: "2 days", "18 hours", "5 minutes". */
export function waitedText(iso: string, locale: string): string {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes >= 24 * 60) return amount(Math.floor(minutes / (24 * 60)), 'day', locale);
  return minutes >= 60 ? amount(Math.floor(minutes / 60), 'hour', locale) : amount(minutes, 'minute', locale);
}

/** Can be approved together with others: nothing needs a closer look. */
export const isReady = (m: MemberRow) => m.flags.length === 0;

/** Which account actions fit this state (Suspend / Block / Open again). */
export function holdActions(m: MemberRow): ('suspend' | 'block' | 'restore')[] {
  if (m.status === 'CLOSED') return [];
  if (m.status === 'SUSPENDED') return ['restore', 'block'];
  if (m.status === 'BLOCKED') return ['restore', 'suspend'];
  return ['suspend', 'block'];
}

/** Which of the ticked members an action can change (the number on its button). */
export function fitting(members: MemberRow[], action: 'reject' | 'suspend' | 'block' | 'restore'): MemberRow[] {
  const held = (m: MemberRow) => m.status === 'SUSPENDED' || m.status === 'BLOCKED';
  switch (action) {
    case 'reject':
      return members.filter(isWaiting);
    // Blocked ones stay blocked: they open only when Super Admin opens them.
    case 'suspend':
      return members.filter((m) => m.status !== 'CLOSED' && !held(m));
    case 'block':
      return members.filter((m) => m.status !== 'CLOSED' && m.status !== 'BLOCKED');
    case 'restore':
      return members.filter(held);
  }
}

/** Text of a red flag; a flag this version does not know yet is left out (never a raw code on screen). */
export function flagTexts(t: Messages['admin'], flags: string[], short = false): string[] {
  const known: Record<string, string> = short ? t.flagShort : t.flag;
  return flags.flatMap((f) => known[f] ?? []);
}

/** What a paid place or an ad cannot do now, in words; undefined = something else. */
export const placeWrong = (m: Messages, code: string | undefined): string | undefined => (code && Object.hasOwn(m.promote.err, code) ? m.promote.err[code as keyof typeof m.promote.err] : code === 'PLACE_WRONG' ? m.promote.admin.errWrong : undefined);

export function adminErrorText(m: Messages, res: Extract<ApiResult<unknown>, { ok: false }>): string {
  // What is said about paid places and ads (Phase 11.9), to the member and to Aangan.
  const place = placeWrong(m, res.error.code);
  if (place) return place;
  switch (res.error.code) {
    case 'MEMBER_STATE_CHANGED':
      return m.admin.changed;
    case 'DEMO_USED':
      return m.memberControl.errDemo;
    case 'PRIVATE_SHUT':
      return m.privateData.errShut;
    case 'PRIVATE_NOBODY':
      return m.privateData.errNobody;
    case 'NOTHING_CHANGED':
      return m.memberControl.errSame;
    case 'BACK_OVER':
      return m.memberControl.errOver;
    case 'BACK_RUNS':
      return m.memberControl.errRuns;
    case 'EMAIL_TAKEN':
      return m.memberControl.errEmail;
    case 'EMAIL_RESERVED':
      return m.memberControl.errKept;
    case 'EMAIL_DISPOSABLE':
      return m.memberControl.errMail;
    case 'REVIEW_CHANGED':
      return m.reviews.errChanged;
    case 'BACK_NOT_POSSIBLE':
      return m.activity.errBack;
    case 'FILE_NOT_OURS':
      return m.settingsFile.errFile;
    case 'FEATURE_TIME':
      return m.switches.dayWrong;
    case 'MEMBER_NOT_FOUND':
      return m.admin.notFound;
    case 'MERGE_NOT_POSSIBLE':
      return m.admin.mergeNot;
    case 'MERGE_OTHER_ACTIVE':
      return m.admin.mergeOther;
    case 'UPI_WRONG':
      return m.paySet.upiWrong;
    case 'BILL_DECIDED':
    case 'BILL_CLOSED':
      return m.paySet.errDecided;
    case 'UTR_USED':
      return m.paySet.errUtr;
    case 'PAYMENT_NOT_TESTED':
      return m.paySet.errTest;
    case 'PAYMENT_KEYS_REFUSED':
      return m.paySet.errRefused;
    case 'PAYMENT_COMPANY_DOWN':
      return m.paySet.errDown;
    case 'PAYMENT_KEYS_WRONG':
      return m.paySet.errKeys;
    case 'PLAN_WRONG':
      return m.plans.errWrong;
    case 'DEMO_TOO_SHORT':
      return m.demo.errShort;
    case 'DEMO_TOO_LONG':
      return m.demo.errLong;
    case 'DEMO_COUNT_CHANGED':
      return m.demo.errCount;
    case 'INVITE_ENDED':
      return m.admin.changed;
    case 'TEAM_EMAIL_USED':
      return m.team.errEmail;
    case 'STAFF_ROLE_NAME_USED':
      return m.staff.errName;
    case 'SERVICES_FULL':
      return m.myServices.errFull;
    case 'SERVICE_GONE':
      return m.myServices.errGone;
    case 'BANNERS_FULL':
      return m.banners.errFull;
    case 'BRAND_NOT_RIGHT':
      return m.branding.notRight;
    case 'BANNER_NO_PHOTO':
      return m.banners.errPhoto;
    case 'BANNERS_CHANGED':
    case 'EVENT_GONE':
    case 'TICKET_CHANGED':
      return m.admin.changed;
    case 'DOWNLOAD_EMPTY':
      return m.download.errEmpty;
    case 'DOWNLOAD_TOO_MANY':
      return m.download.errMany;
    case 'FEATURED_THERE':
      return m.featured.errThere;
    case 'FEATURED_CLOSED':
      return m.featured.errClosed;
    case 'BANNER_LINK_GONE':
      return m.banners.errLink;
    case 'FILE_NOT_PHOTO':
      return m.brokerProfile.notPhoto;
    case 'FILE_TOO_BIG':
    case 'FILES_OFF':
      return m.brokerProfile.photoFail;
    case 'COMPANY_NO_ANSWER':
      return m.loginSet.errAnswer;
    case 'IP_INVALID':
      return m.watch.errAddress;
    case 'FEATURE_MEMBER':
      return m.switches.errMember;
    case 'FEATURE_TOO_MANY':
      return m.switches.errMany;
    case 'IP_OWN':
      return m.watch.errOwn;
    case 'IP_ALREADY':
      return m.watch.errAlready;
    case 'LIMIT_INVALID':
      return m.watch.errLimit;
    case 'SMS_NOT_READY':
      return m.loginSet.errSms;
    case 'REMEMBER_DAYS_INVALID':
      return m.admin.daysHint;
    case 'COMPANY_NO_KEY':
    case 'MAP_KEY_MISSING':
      return m.maps.errKey;
    case 'LISTING_CHANGED':
      return m.listings.changed;
    case 'LISTING_GONE':
      return m.listings.gone;
    case 'LISTINGS_NOT_ONE':
      return m.checks.notOne;
    case 'LAST_PHOTO':
      return m.checks.lastPhoto;
    case 'FEATURED_ASKED':
      return m.listingHelp.featuredAsked;
    case 'LOCKER_GONE':
    case 'FILE_GONE':
      return m.locker.wrong.GONE;
    case 'OTP_TOO_SOON':
    case 'OTP_HOURLY_LIMIT':
    case 'OTP_LOCKED':
      return otpErrorText(m.otp, res);
    case 'LISTING_PLACES_FULL':
      return m.listingHelp.full;
    case 'LISTING_DAY_FULL':
    case 'LISTING_NOT_COMPLETE':
      return failText(res.error.code, m);
    case 'ACCOUNT_NOT_ACTIVE':
      return m.listingHelp.notOpen;
    case 'LISTING_OWNER_WRONG':
      return m.listings.ownerWrong;
    case 'LIST_NAME_USED':
      return m.lists.errName;
    case 'RERA_TAKEN':
      return m.rera.errBadge;
    case 'RERA_SAME':
      return m.rera.errSame;
    case 'PHONE_TAKEN':
      return m.phones.errTaken;
    case 'PHONE_SAME':
      return m.phones.errSame;
    case 'PHONE_CHANGE_GONE':
    case 'PHONE_CHANGE_WAITING':
    case 'PHONE_CHANGE_TOO_SOON':
    case 'RERA_GONE':
    case 'RERA_WAITING':
    case 'LIST_ENTRY_GONE':
      return m.admin.changed;
    case 'POLICY_DRAFT_CHANGED':
      return m.policyEdit.errDraft;
    case 'POLICY_NOT_READY':
      return m.policyEdit.errReady;
    case 'POLICY_SAME':
      return m.policyEdit.errSame;
    case 'POLICY_FULL':
      return m.policyEdit.errFull;
    case 'NOTICES_FULL':
      return m.helpContent.full;
    case 'NOT_A_TEST':
      return m.helpContent.notTest;
    case 'TRANSLATE_OFF':
      return m.policyEdit.errOff;
    case 'TRANSLATE_LIMIT':
      return m.policyEdit.errLimit;
    case 'TRANSLATE_FAILED':
      return m.policyEdit.errTranslate;
    case 'TWO_FACTOR_WRONG':
      return m.twoFactor.wrong;
    case 'TWO_FACTOR_LOCKED':
      return m.twoFactor.locked;
    case 'TOO_MANY_REQUESTS':
      return fill(m.otp.tooMany, { s: res.error.retryAfterSeconds ?? 60 });
    case 'NETWORK':
      return m.otp.network;
    default:
      return m.admin.failed;
  }
}
