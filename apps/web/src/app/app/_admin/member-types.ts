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
export interface ListPage<T> {
  items: T[];
  nextCursor: string | null;
  total: number | null;
}
export const PAGE_SIZE = 20;

export const STATE_TONE: Record<AccountStatus, BadgeTone> = {
  PENDING: 'warn',
  DEMO: 'info',
  ACTIVE: 'ok',
  DEMO_EXPIRED: 'warn',
  SUSPENDED: 'warn',
  BLOCKED: 'warn',
  CLOSED: 'warn',
};

export function stateLabel(t: Messages['admin'], m: MemberRow): string {
  if (m.rejected) return t.rejected;
  if (m.status === 'DEMO' && m.demoDaysLeft !== null) return fill(t.demoLeft, { n: m.demoDaysLeft });
  return t.state[m.status];
}

/** Text of a red flag; a flag this version does not know yet is left out (never a raw code on screen). */
export function flagTexts(t: Messages['admin'], flags: string[]): string[] {
  const known: Record<string, string> = t.flag;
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
