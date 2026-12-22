import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import type { BadgeTone } from '../../../components/Chip';
import type { ApiResult } from '../../../lib/api';
import type { AccountStatus } from '../../../lib/panel-nav';

/** Answers of apps/api/src/admin/members.controller.ts. */
export type MemberRole = 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR';
export const MEMBER_ROLES: MemberRole[] = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'];
export type StateFilter = AccountStatus | 'HELD';
export const MEMBER_STATES: AccountStatus[] = ['PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED', 'SUSPENDED', 'BLOCKED', 'CLOSED'];

export interface MemberRow {
  id: string;
  fullName: string;
  role: MemberRole;
  status: AccountStatus;
  city: string | null;
  createdAt: string;
  demoDaysLeft: number | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  flags: string[];
  rejected: boolean;
}
/** A row of the Members list: the email only in short form, null for a closed account. */
export interface MemberListRow extends MemberRow {
  emailMasked: string | null;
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
export interface MemberDetail extends MemberRow {
  demoDays: number | null;
  email: string;
  phone: string | null;
  demoTotalDays: number | null;
  demoEndsAt: string | null;
  twoFactorOn: boolean;
  devicesLoggedIn: number;
  lastSeenAt: string | null;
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
  return t.state[m.status];
}

/** In the approval queue: Super Admin has not said yes or no yet. */
export const isWaiting = (m: MemberRow) => m.status === 'PENDING' && !m.rejected;

const DATE_LOCALE: Record<string, string> = { en: 'en-GB', hi: 'hi-IN', gu: 'gu-IN' };
/** "Today, 09:42" or "18 Dec 2026". */
export function joinedText(t: Messages['admin'], iso: string, locale: string): string {
  const at = new Date(iso);
  const as = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(DATE_LOCALE[locale] ?? locale, options).format(at);
  return at.toDateString() === new Date().toDateString()
    ? `${t.today}, ${as({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`
    : as({ day: '2-digit', month: 'short', year: 'numeric' });
}

/** "Today, 09:42", "Yesterday, 17:20" or "20 Dec, 11:05" (with the year when it is another one). */
export function whenText(t: Messages['admin'], iso: string, locale: string): string {
  const at = new Date(iso);
  const as = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(DATE_LOCALE[locale] ?? locale, options).format(at);
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const day =
    at.toDateString() === now.toDateString()
      ? t.today
      : at.toDateString() === yesterday.toDateString()
        ? t.yesterday
        : as({ day: '2-digit', month: 'short', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
  return `${day}, ${as({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
}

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

/** Text of a red flag; a flag this version does not know yet is left out (never a raw code on screen). */
export function flagTexts(t: Messages['admin'], flags: string[], short = false): string[] {
  const known: Record<string, string> = short ? t.flagShort : t.flag;
  return flags.flatMap((f) => known[f] ?? []);
}

export function adminErrorText(m: Messages, res: Extract<ApiResult<unknown>, { ok: false }>): string {
  switch (res.error.code) {
    case 'MEMBER_STATE_CHANGED':
      return m.admin.changed;
    case 'MEMBER_NOT_FOUND':
      return m.admin.notFound;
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
