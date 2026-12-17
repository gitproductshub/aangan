import { decryptText, encryptText } from '../common/crypto.js';

const PURPOSE = 'device-lock-link';
/** "Aap nahi the?" link in the email works for 7 days. */
export const LOCK_LINK_SECONDS = 7 * 24 * 60 * 60;

export function sealLockLink(secret: string, userId: string, now = Date.now()): string {
  return encryptText(secret, PURPOSE, JSON.stringify({ u: userId, x: now + LOCK_LINK_SECONDS * 1000 }));
}

/** The member id inside the link, or null when changed, expired or not ours. */
export function openLockLink(secret: string, sealed: string, now = Date.now()): string | null {
  const text = decryptText(secret, PURPOSE, sealed);
  if (!text) return null;
  try {
    const p = JSON.parse(text) as { u?: unknown; x?: unknown };
    return typeof p.u === 'string' && typeof p.x === 'number' && p.x > now ? p.u : null;
  } catch {
    return null;
  }
}
