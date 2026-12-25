/**
 * Content-Security-Policy of every page (V5-24, CLAUDE.md section 20 point 7: strict CSP, outside scripts only the
 * needed ones). Scripts run only with this request's nonce ('strict-dynamic': a script the page's own code adds, like
 * the captcha script, is allowed; any other inline or injected script is blocked). Outside parties: Cloudflare
 * Turnstile and the Google reCAPTCHA backup (captcha frames), and the Sentry address for error reports.
 *
 * Styles keep 'unsafe-inline': the locked UI uses style attributes, which a nonce cannot cover. Style injection
 * cannot run code, so the script rule is what protects the page.
 */
/** The pictures of the free map (OpenStreetMap, without a key). Those of Ola Maps come through our own address. */
export const MAP_TILES = 'https://tile.openstreetmap.org';
/** Pictures of Google Maps and the names of their sources, when Super Admin chooses it (Phase 3.5b). */
const GOOGLE_TILES = 'https://tile.googleapis.com';

export interface CspOptions {
  nonce: string;
  /** Development needs eval for React's debug stacks; production never. */
  dev: boolean;
  /** Origin that receives browser error reports (from the Sentry DSN), if set. */
  reportOrigin?: string;
}

const CAPTCHA_FRAMES = ['https://challenges.cloudflare.com', 'https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'];
const CAPTCHA_SCRIPTS = ['https://challenges.cloudflare.com', 'https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'];

export function buildCsp({ nonce, dev, reportOrigin }: CspOptions): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // Host names are a fallback for old browsers; modern ones follow the nonce + 'strict-dynamic'.
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...CAPTCHA_SCRIPTS, ...(dev ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', MAP_TILES, GOOGLE_TILES],
    'font-src': ["'self'"],
    'connect-src': ["'self'", 'https://challenges.cloudflare.com', GOOGLE_TILES, ...(reportOrigin ? [reportOrigin] : [])],
    'frame-src': CAPTCHA_FRAMES,
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    'media-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  const parts = Object.entries(directives).map(([name, values]) => `${name} ${values.join(' ')}`);
  if (!dev) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}

/** The origin (scheme + host) of a Sentry DSN, or undefined when it is missing or not a valid https address. */
export function reportOriginOf(dsn: string | undefined): string | undefined {
  if (!dsn) return undefined;
  try {
    const url = new URL(dsn);
    return url.protocol === 'https:' ? url.origin : undefined;
  } catch {
    return undefined;
  }
}
