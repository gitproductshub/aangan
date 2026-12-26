import { decryptText, encryptText } from '../common/crypto.js';
import type { AppConfig } from '../config.js';

const PURPOSE = 'device-lock-link';
/** "Aap nahi the?" link in the email works for 7 days. */
const LOCK_LINK_SECONDS = 7 * 24 * 60 * 60;

/** Which email the lock link came from (written in the audit entry for Super Admin). */
export type LockVia = 'device_lock_link' | 'email_change_link';

export function sealLockLink(secret: string, userId: string, now = Date.now(), via: LockVia = 'device_lock_link'): string {
  return encryptText(secret, PURPOSE, JSON.stringify({ u: userId, x: now + LOCK_LINK_SECONDS * 1000, v: via }));
}

/** The member id inside the link (and where it came from), or null when changed, expired or not ours. */
export function openLockLink(secret: string, sealed: string, now = Date.now()): { userId: string; via: LockVia } | null {
  const text = decryptText(secret, PURPOSE, sealed);
  if (!text) return null;
  try {
    const p = JSON.parse(text) as { u?: unknown; x?: unknown; v?: unknown };
    if (typeof p.u !== 'string' || typeof p.x !== 'number' || p.x <= now) return null;
    return { userId: p.u, via: p.v === 'email_change_link' ? 'email_change_link' : 'device_lock_link' };
  } catch {
    return null;
  }
}

/**
 * The website's address, for links in emails. CORS_ORIGINS is normally empty (the website forwards /api/v1 on its own
 * address), so the Google redirect address (<website>/api/v1/auth/google/callback, required on staging / live) names it.
 */
export function websiteOrigin(config: AppConfig): string {
  const google = config.google?.redirectUri;
  return config.corsOrigins[0] ?? (google ? new URL(google).origin : 'http://localhost:3000');
}

/** Full "Aap nahi the?" lock page address for an email. */
export function lockUrl(config: AppConfig, userId: string, via: LockVia): string {
  return `${websiteOrigin(config)}/lock?t=${sealLockLink(config.hashSecret, userId, Date.now(), via)}`;
}
