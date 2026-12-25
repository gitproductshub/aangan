import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.js';
import { accountView } from './account-state.js';
import { buildCookie, cookieNames, readCookie } from './cookies.js';
import { deviceKind, deviceLabel } from './device.js';
import { parseLoginSessionSetting, isLocked, sessionEnd, sessionKind, shouldTouch } from './session.rules.js';

const H = 60 * 60_000;
const DAY = 24 * H;

describe('login session rules (owner rule 15 Dec, V5 point 26)', () => {
  const t0 = new Date('2026-12-15T10:00:00Z');
  const later = new Date(t0.getTime() + 3 * DAY);

  it('Remember me slides by the Super Admin number of days; not ticked = 1 day from login; admin = 12 hours, locked after 30 minutes', () => {
    expect(sessionKind('BROKER', true)).toBe('remembered');
    expect(sessionKind('CUSTOMER', false)).toBe('browser');
    expect(sessionKind('SUPER_ADMIN', true)).toBe('admin');
    expect(sessionKind('STAFF', false)).toBe('admin');

    expect(sessionEnd('remembered', t0, later, 7).getTime()).toBe(later.getTime() + 7 * DAY);
    expect(sessionEnd('remembered', t0, later, 30).getTime()).toBe(later.getTime() + 30 * DAY);
    expect(sessionEnd('browser', t0, later, 7).getTime()).toBe(t0.getTime() + DAY);
    expect(sessionEnd('admin', t0, later, 7).getTime()).toBe(t0.getTime() + 12 * H);
    expect(isLocked('admin', t0, new Date(t0.getTime() + 30 * 60_000 - 1))).toBe(false);
    expect(isLocked('admin', t0, new Date(t0.getTime() + 30 * 60_000))).toBe(true);
    for (const kind of ['remembered', 'browser'] as const) expect(isLocked(kind, t0, new Date(t0.getTime() + 20 * H))).toBe(false);
  });

  it('renews a used session at most hourly (admin: every minute); never the 1-day one', () => {
    expect(shouldTouch('remembered', t0, new Date(t0.getTime() + 59 * 60_000))).toBe(false);
    expect(shouldTouch('remembered', t0, new Date(t0.getTime() + H))).toBe(true);
    expect(shouldTouch('admin', t0, new Date(t0.getTime() + 60_000))).toBe(true);
    expect(shouldTouch('browser', t0, new Date(t0.getTime() + 10 * H))).toBe(false);
  });

  it('reads only valid stored settings', () => {
    expect(parseLoginSessionSetting({ rememberDays: 15 })).toEqual({ rememberDays: 15 });
    for (const bad of [null, 7, '7', {}, { rememberDays: 0 }, { rememberDays: 2.5 }, { rememberDays: 366 }]) {
      expect(parseLoginSessionSetting(bad)).toBeNull();
    }
  });
});

describe('login cookies and device', () => {
  const dev = loadConfig({ DATABASE_URL: 'postgresql://x@localhost/x', DATABASE_SSL: 'off' });
  const staging = { ...dev, environment: 'staging' as const };

  it('httpOnly + SameSite=Lax always; Secure and __Host- outside development', () => {
    expect(cookieNames(dev).session).toBe('aangan_sid');
    expect(cookieNames(staging).session).toBe('__Host-aangan_sid');
    expect(buildCookie(dev, 'a', 'b')).toBe('a=b; Path=/; HttpOnly; SameSite=Lax');
    expect(buildCookie(staging, 'a', 'b', 60)).toBe('a=b; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=60');
  });

  it('reads only our own token shape', () => {
    const token = 'A'.repeat(43);
    expect(readCookie(`x=1; aangan_sid=${token}; y=2`, 'aangan_sid')).toBe(token);
    expect(readCookie('aangan_sid=<script>', 'aangan_sid')).toBeUndefined();
    expect(readCookie(undefined, 'aangan_sid')).toBeUndefined();
  });

  it('tells phone from computer and makes a short label', () => {
    const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';
    const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
    expect(deviceKind(android, undefined)).toBe('PHONE');
    expect(deviceKind(windows, undefined)).toBe('COMPUTER');
    expect(deviceKind(windows, '?1')).toBe('PHONE');
    expect(deviceLabel(android)).toBe('Chrome on Android');
    expect(deviceLabel(windows)).toBe('Chrome on Windows');
    expect(deviceLabel(undefined)).toBe('Browser on device');
  });
});

describe('account state (V5-22, Common p3)', () => {
  const now = new Date('2026-12-17T10:00:00Z');
  const created = new Date('2026-12-10T10:00:00Z');

  it('a running demo shows days left of the total; the last part of a day counts as 1', () => {
    const end = new Date(now.getTime() + 2.5 * DAY);
    expect(accountView('DEMO', end, created, now)).toEqual({ status: 'DEMO', demo: { daysLeft: 3, totalDays: 10 } });
    expect(accountView('DEMO', new Date(now.getTime() + 60_000), created, now).demo?.daysLeft).toBe(1);
  });

  it('a demo whose end has passed is DEMO_EXPIRED at once (login allowed, plan screen)', () => {
    expect(accountView('DEMO', now, created, now)).toEqual({ status: 'DEMO_EXPIRED', demo: null });
    expect(accountView('DEMO', new Date(now.getTime() - 1), created, now).status).toBe('DEMO_EXPIRED');
  });

  it('other states are kept as stored, with no demo', () => {
    for (const s of ['PENDING', 'ACTIVE', 'DEMO_EXPIRED', 'SUSPENDED', 'BLOCKED'] as const) {
      expect(accountView(s, null, created, now)).toEqual({ status: s, demo: null });
    }
    expect(accountView('ACTIVE', new Date(now.getTime() + DAY), created, now).demo).toBeNull();
  });
});
