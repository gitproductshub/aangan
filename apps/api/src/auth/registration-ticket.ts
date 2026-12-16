import { decryptText, encryptText } from '../common/crypto.js';
import { cleanEmail, normalizeEmail } from '../common/email.js';

/** How long "Create account" after a login without an account keeps the email verified (owner rule 16 Dec). */
export const REGISTRATION_TICKET_SECONDS = 15 * 60;
/** Longest sealed ticket we read back (an email of 254 characters + Google id hash, encrypted). */
export const REGISTRATION_TICKET_MAX = 900;

const PURPOSE = 'registration-ticket';

export interface RegistrationTicket {
  /** The email the person proved (code or Google), as typed / given by Google, lower case. */
  email: string;
  /** Keyed hash of the Google account id, when the email came from Google (linked to the new account). */
  googleSubjectHash?: string;
  /** "email" = proved with an email code at login; "google" = Google login. */
  via: 'email' | 'google';
}

/**
 * A login proved an email but no account uses it (Phase 1.5 / 1.6): the server gives a 15-minute ticket so
 * Registration opens with this email already verified (owner rule 16 Dec). The ticket is encrypted (AES-GCM) and
 * lives in an httpOnly cookie: the page cannot read or change it, and nothing is stored in the database.
 */
export function sealTicket(secret: string, ticket: RegistrationTicket, now = Date.now()): string {
  const payload = { e: cleanEmail(ticket.email), g: ticket.googleSubjectHash, v: ticket.via, x: now + REGISTRATION_TICKET_SECONDS * 1000 };
  return encryptText(secret, PURPOSE, JSON.stringify(payload));
}

/** The ticket, or null when missing, changed, expired or not ours. */
export function openTicket(secret: string, sealed: string | undefined, now = Date.now()): RegistrationTicket | null {
  if (!sealed) return null;
  const text = decryptText(secret, PURPOSE, sealed);
  if (!text) return null;
  try {
    const p = JSON.parse(text) as { e?: unknown; g?: unknown; v?: unknown; x?: unknown };
    if (typeof p.e !== 'string' || typeof p.x !== 'number' || p.x <= now) return null;
    if (p.v !== 'email' && p.v !== 'google') return null;
    return { email: p.e, via: p.v, ...(typeof p.g === 'string' ? { googleSubjectHash: p.g } : {}) };
  } catch {
    return null;
  }
}

/** true when the ticket proves this email (Gmail dots / plus count as the same address, V5-21). */
export function ticketMatches(ticket: RegistrationTicket | null, email: string): boolean {
  return ticket !== null && normalizeEmail(ticket.email) === normalizeEmail(email);
}
