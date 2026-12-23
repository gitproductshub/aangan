import { decryptText, encryptText } from '../common/crypto.js';
import type { DeviceKind } from '../generated/prisma/client.js';

/** The login is half done (code / Google proved): the authenticator step has 10 minutes. */
export const TWO_FACTOR_TICKET_SECONDS = 10 * 60;
export const TWO_FACTOR_TICKET_MAX = 1200;
const PURPOSE = 'two-factor-ticket';
/** Setting 2FA up from Settings: the new secret waits this long for its first code. */
const PENDING_PURPOSE = 'two-factor-pending';
const TWO_FACTOR_PENDING_SECONDS = 10 * 60;

/** Everything the finished login needs, kept (encrypted) in an httpOnly cookie, never in the page. */
export interface TwoFactorTicket {
  userId: string;
  method: 'email_otp' | 'google' | 'register';
  rememberMe: boolean;
  device: { token: string | undefined; kind: DeviceKind; label: string };
  previousSessionToken: string | undefined;
  linkGoogle: string | undefined;
  /** verify = the account has an authenticator; setup = it must make one now (`secret` is the new one). */
  step: 'verify' | 'setup';
  secret: string | undefined;
}

export function sealTwoFactorTicket(secret: string, ticket: TwoFactorTicket, now = Date.now()): string {
  const payload = {
    u: ticket.userId,
    m: ticket.method,
    r: ticket.rememberMe,
    d: { t: ticket.device.token, k: ticket.device.kind, l: ticket.device.label },
    p: ticket.previousSessionToken,
    g: ticket.linkGoogle,
    s: ticket.step,
    c: ticket.secret,
    x: now + TWO_FACTOR_TICKET_SECONDS * 1000,
  };
  return encryptText(secret, PURPOSE, JSON.stringify(payload));
}

/** The ticket, or null when missing, changed, expired or not ours. */
export function openTwoFactorTicket(secret: string, sealed: string | undefined, now = Date.now()): TwoFactorTicket | null {
  if (!sealed) return null;
  const text = decryptText(secret, PURPOSE, sealed);
  if (!text) return null;
  try {
    const p = JSON.parse(text) as Record<string, unknown> & { d?: Record<string, unknown> };
    const d = p.d;
    if (typeof p.u !== 'string' || typeof p.x !== 'number' || p.x <= now || !d) return null;
    if (p.m !== 'email_otp' && p.m !== 'google' && p.m !== 'register') return null;
    if (p.s !== 'verify' && p.s !== 'setup') return null;
    if (d.k !== 'PHONE' && d.k !== 'COMPUTER') return null;
    return {
      userId: p.u,
      method: p.m,
      rememberMe: p.r === true,
      device: { token: typeof d.t === 'string' ? d.t : undefined, kind: d.k, label: typeof d.l === 'string' ? d.l : 'Browser' },
      previousSessionToken: typeof p.p === 'string' ? p.p : undefined,
      linkGoogle: typeof p.g === 'string' ? p.g : undefined,
      step: p.s,
      secret: typeof p.c === 'string' ? p.c : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * A new authenticator secret waiting for its first code (Manage account > two-step login), tied to the member and to the
 * authenticator it replaces (`replaces` = when that one was made; null = 2FA is off now).
 */
export function sealPendingSecret(secret: string, userId: string, totpSecret: string, replaces: Date | null, now = Date.now()): string {
  return encryptText(secret, PENDING_PURPOSE, JSON.stringify({ u: userId, c: totpSecret, r: replaces?.getTime(), x: now + TWO_FACTOR_PENDING_SECONDS * 1000 }));
}

export function openPendingSecret(secret: string, sealed: string, userId: string, now = Date.now()): { secret: string; replaces: Date | null } | null {
  const text = decryptText(secret, PENDING_PURPOSE, sealed);
  if (!text) return null;
  try {
    const p = JSON.parse(text) as { u?: unknown; c?: unknown; r?: unknown; x?: unknown };
    if (p.u !== userId || typeof p.c !== 'string' || typeof p.x !== 'number' || p.x <= now) return null;
    return { secret: p.c, replaces: typeof p.r === 'number' ? new Date(p.r) : null };
  } catch {
    return null;
  }
}
