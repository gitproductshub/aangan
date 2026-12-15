import type { AccountRole } from '../generated/prisma/client.js';

/**
 * Login session rules (owner rule 15 Dec, V5 point 26; admin idle V5-24).
 * - "Remember me" ticked: stays logged in; every use moves the end forward again (sliding). Unused for
 *   `rememberDays` days = logged out. The number of days is a Super Admin setting (Master Control > Security >
 *   "Login session"), never fixed in code; default 7.
 * - Not ticked: the login ends when the browser / app is closed (cookie without an end date), and at most 1 day.
 * - Super Admin and staff: always logged out after 30 minutes without use; "Remember me" does not apply.
 */
export const SESSION_RULES = {
  defaultRememberDays: 7,
  minRememberDays: 1,
  maxRememberDays: 365,
  /** Not ticked: at most 1 day from login. */
  shortMaxMs: 24 * 60 * 60_000,
  /** Super Admin / staff idle logout (V5-24). */
  adminIdleMs: 30 * 60_000,
  /** How often a used session's end is moved forward (saves a database write on every request). */
  touchEveryMs: 60 * 60_000,
  adminTouchEveryMs: 60_000,
} as const;

export type LoginSessionSetting = {
  rememberDays: number;
};

function isAdminRole(role: AccountRole): boolean {
  return role === 'SUPER_ADMIN' || role === 'STAFF';
}

export function parseLoginSessionSetting(stored: unknown): LoginSessionSetting | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const days = (stored as { rememberDays?: unknown }).rememberDays;
  return isValidRememberDays(days) ? { rememberDays: days } : null;
}

export function isValidRememberDays(days: unknown): days is number {
  return (
    typeof days === 'number' &&
    Number.isInteger(days) &&
    days >= SESSION_RULES.minRememberDays &&
    days <= SESSION_RULES.maxRememberDays
  );
}

export type SessionKind = 'remembered' | 'browser' | 'admin';

export function sessionKind(role: AccountRole, rememberMe: boolean): SessionKind {
  if (isAdminRole(role)) return 'admin';
  return rememberMe ? 'remembered' : 'browser';
}

/** When a session ends if it is not used again, counted from `now` (login or last use). */
export function sessionEnd(kind: SessionKind, createdAt: Date, now: Date, rememberDays: number): Date {
  switch (kind) {
    case 'admin':
      return new Date(now.getTime() + SESSION_RULES.adminIdleMs);
    case 'remembered':
      return new Date(now.getTime() + rememberDays * 24 * 60 * 60_000);
    case 'browser':
      return new Date(createdAt.getTime() + SESSION_RULES.shortMaxMs);
  }
}

/** Whether a used session should get a new end now (sliding kinds only, not on every request). */
export function shouldTouch(kind: SessionKind, lastSeenAt: Date, now: Date): boolean {
  if (kind === 'browser') return false;
  const every = kind === 'admin' ? SESSION_RULES.adminTouchEveryMs : SESSION_RULES.touchEveryMs;
  return now.getTime() - lastSeenAt.getTime() >= every;
}
