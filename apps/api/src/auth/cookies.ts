import type { AppConfig } from '../config.js';

/**
 * Login cookies. httpOnly (page scripts cannot read them), SameSite=Lax (not sent on cross-site POSTs, CSRF),
 * Secure + "__Host-" prefix outside development (only over https, only for this exact site).
 * The website forwards /api/v1 to the API, so these are first-party cookies of the website's address.
 */
export interface CookieNames {
  session: string;
  device: string;
  /** One Google login flow, 10 minutes (Phase 1.6). */
  googleFlow: string;
  /** Registration ticket: an email proven at login (code or Google) but without an account, 15 minutes (Phase 1.7). */
  registration: string;
  /** Half-done login waiting for the authenticator code, 10 minutes (Phase 1.10). */
  twoFactor: string;
  /** "Switch panel" (Phase 2.9): the test account a Super Admin is working as; worth nothing without his own session cookie. */
  test: string;
  /** "View as user" (Phase 9.6): the member a staff member looks at; worth nothing without his own session cookie. */
  look: string;
}

export function cookieNames(config: AppConfig): CookieNames {
  const prefix = config.environment === 'development' ? '' : '__Host-';
  return {
    session: `${prefix}aangan_sid`,
    device: `${prefix}aangan_did`,
    googleFlow: `${prefix}aangan_gflow`,
    registration: `${prefix}aangan_reg`,
    twoFactor: `${prefix}aangan_2fa`,
    test: `${prefix}aangan_test`,
    look: `${prefix}aangan_look`,
  };
}

/**
 * Reads one cookie from the Cookie header (no library needed for this). Our values are base64url (tokens up to 100
 * characters; sealed values with dots up to `max`): anything else is not ours.
 */
export function readCookie(header: string | undefined, name: string, max = 100): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) {
      const value = part.slice(eq + 1).trim();
      return value.length >= 20 && value.length <= max && /^[A-Za-z0-9_.-]+$/.test(value) ? value : undefined;
    }
  }
  return undefined;
}

/** A Set-Cookie value. maxAgeSeconds undefined = ends when the browser closes; 0 = delete now. */
export function buildCookie(config: AppConfig, name: string, value: string, maxAgeSeconds?: number): string {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (config.environment !== 'development') parts.push('Secure');
  if (maxAgeSeconds !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`);
  return parts.join('; ');
}

/** Browsers keep a cookie at most 400 days; the device id lives that long (renewed on every login). */
export const DEVICE_COOKIE_SECONDS = 400 * 24 * 60 * 60;
