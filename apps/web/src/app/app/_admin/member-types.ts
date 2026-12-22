import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import type { BadgeTone } from '../../../components/Chip';
import type { ApiResult } from '../../../lib/api';
import type { AccountStatus } from '../../../lib/panel-nav';

/** Answers of apps/api/src/admin/members.controller.ts. */
export type MemberRole = 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR';
export const MEMBER_ROLES: MemberRole[] = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'];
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
export interface WaitingRow extends MemberRow {
  demoDays: number | null;
}
export interface MemberDetail extends WaitingRow {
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

/** "5 days" in the page language, with the right word for one day. */
export const days = (n: number, locale: string) => new Intl.NumberFormat(locale, { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(n);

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
