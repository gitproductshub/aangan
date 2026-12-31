import type { DatabaseSsl } from './database/pool-config.js';

/**
 * App configuration, read once from environment variables.
 * Secrets never live in code or git: they are set in the hosting "Environment Variables" page.
 */
type AppEnvironment = 'development' | 'staging' | 'production';

export interface AppConfig {
  environment: AppEnvironment;
  port: number;
  corsOrigins: string[];
  apiDocs: boolean;
  version: string;
  /** How many proxies sit in front of the API (the door of our server = 1). Used to find the real IP. */
  trustProxyHops: number;
  /**
   * Behind Cloudflare (live, Part 12): take the visitor IP from CF-Connecting-IP. Only switch on when the server accepts
   * traffic from Cloudflare alone, else anyone could fake the header. Env TRUST_CF_CONNECTING_IP=true.
   */
  trustCloudflareIp: boolean;
  database: {
    url: string;
    ssl: DatabaseSsl;
    poolMax: number;
  };
  /** Key for keyed hashes (OTP codes, addresses, later phone numbers). Never stored anywhere but the env. */
  hashSecret: string;
  /**
   * Email providers (V5-25, owner rule 15 Dec): Brevo SMTP relay (staging) and the owner's own domain server (live).
   * null = no keys in the env. Which one sends is Super Admin's switch; with none, email answers "service unavailable".
   */
  email: {
    smtp: SmtpConfig | null;
    brevo: SmtpConfig | null;
  };
  /** Requests per minute (V5-24, owner rule 16 Dec); env RATE_LIMIT_*, never hard-coded in routes. */
  rateLimits: RateLimits;
  /** Captcha keys per provider (V5-25). A provider without keys cannot be switched on. */
  captcha: {
    turnstile: CaptchaKeys | null;
    recaptcha: CaptchaKeys | null;
  };
  /** Google login (Phase 1.6; required on staging / live). null only on a developer machine without keys. */
  google: GoogleConfig | null;
  /**
   * Aangan support number for the "contact us" buttons of the pending / demo-expired / blocked screens (Common p3).
   * Public, not a secret. null = not set yet: the screens then show no Call / WhatsApp button. Super Admin's
   * Support settings (Part 10) will replace it later.
   */
  support: { phone: string | null; whatsapp: string | null };
  /**
   * Minimum version check (V5-19): the oldest website build allowed to keep running, and website versions switched
   * off at once (a bad release). Open copies read this and refresh themselves. Env APP_MIN_BUILD (a YYYYMMDDHHmm
   * number) and APP_BLOCKED_VERSIONS (comma-separated version ids). Super Admin has the switch "Old versions off" (GateService, Phase 10.14).
   */
  versionPolicy: { minBuild: number; blocked: string[] };
  /**
   * Email of the first Super Admin (owner), made once at start when no Super Admin exists (Phase 1.10). Not a secret.
   * null = not set (nothing is made).
   */
  superAdminEmail: string | null;
  /**
   * Sentry address for error alerts (V5-24, Phase 1.12), from SENTRY_DSN. Not a password (the website shows its own),
   * but it lives only in the hosting Environment Variables. null = not set: no reports (startup warning outside dev).
   */
  sentryDsn: string | null;
  /**
   * Google Gemini (owner, 23 Dec 2026): Super Admin writes the Terms / Privacy in English, Hindi and Gujarati
   * come by themselves. null = no key yet: the English is saved, publishing a changed text waits.
   */
  translation: TranslationConfig | null;
  /** Microsoft Translator, the second company (Phase 10.3): AZURE_TRANSLATE_KEY + AZURE_TRANSLATE_REGION. null = not set. */
  azureTranslate: AzureTranslateConfig | null;
  /**
   * Photos, videos and PDFs (Phase 3.3): any storage that speaks S3 (now: the files box on our server). null = no or half keys: the server
   * runs, only files cannot be added; /health/ready says it (owner, 25 Dec 2026: this must never stop a deploy).
   */
  storage: StorageConfig | null;
  /** Map companies (Phase 3.5b). null = no key: the server runs, Super Admin only cannot choose that one. The free map needs none. */
  maps: { ola: OlaMapsConfig | null; google: GoogleMapsConfig | null; free: FreeMapConfig };
}

export interface OlaMapsConfig {
  apiKey: string;
  url: string;
}
export interface GoogleMapsConfig {
  /** Seen by the browser: in Google Cloud limited to our website and to the "Map Tiles API". */
  browserKey: string;
  /** Never leaves the server: limited to the "Places API (New)". */
  serverKey: string;
  tilesUrl: string;
  placesUrl: string;
}
export interface FreeMapConfig {
  /** Pictures, for the browser. */
  tilesUrl: string;
  searchUrl: string;
  /** The free search wants to know which program asks. */
  clientName: string;
}

export interface StorageConfig {
  /** Without a slash at the end; the bucket is a part of the path. */
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

export interface AzureTranslateConfig extends TranslationConfig {
  /** The region of the key, like "centralindia". */
  region: string;
}
export interface TranslationConfig {
  apiKey: string;
  /** Google's address; a local test stand-in may replace it only in development (tests). */
  url: string;
}

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta';

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  /** Exactly as typed in Google Cloud ("Authorized redirect URIs"): <website>/api/v1/auth/google/callback. */
  redirectUri: string;
  /** Google's addresses; a local test stand-in may replace them only in development (E2E). */
  authUrl: string;
  tokenUrl: string;
}

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

interface RateLimits {
  /**
   * Any route, per IP. Kept very loose (owner rule 16 Dec): in India thousands of Jio / Airtel / VI / BSNL users share
   * one IP (CGNAT); the real limits are per account and per email (OTP rules).
   */
  perIpPerMinute: number;
  /** Any route, per logged-in session (from any IP). */
  perAccountPerMinute: number;
  /** POST /auth/login/email, per IP. */
  login: number;
  /** POST /otp/email/send, per IP (plus the per-email OTP rules: 30 s, 5 per hour). */
  otpSend: number;
  /** POST /otp/email/verify, per IP (plus 5 wrong codes = 15 minutes locked). */
  otpVerify: number;
  /** Looking for a property, a person or a project, on the website and in the panels, per IP and list. */
  search: number;
}

const RATE_LIMIT_ENV: Record<keyof RateLimits, [string, number]> = {
  perIpPerMinute: ['RATE_LIMIT_PER_IP', 3000],
  perAccountPerMinute: ['RATE_LIMIT_PER_ACCOUNT', 240],
  login: ['RATE_LIMIT_LOGIN', 600],
  otpSend: ['RATE_LIMIT_OTP_SEND', 300],
  otpVerify: ['RATE_LIMIT_OTP_VERIFY', 600],
  search: ['RATE_LIMIT_SEARCH', 600],
};

function loadRateLimits(env: NodeJS.ProcessEnv): RateLimits {
  const out = {} as RateLimits;
  for (const [key, [name, fallback]] of Object.entries(RATE_LIMIT_ENV) as [keyof RateLimits, [string, number]][]) {
    const value = Number(env[name] ?? fallback);
    if (!Number.isInteger(value) || value < 1 || value > 100_000) throw new Error(`${name} must be a number from 1 to 100000`);
    out[key] = value;
  }
  return out;
}

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  /** Sender shown to the member, e.g. "Aangan <no-reply@example.com>". */
  from: string;
  /** implicit = TLS from the first byte (port 465); starttls = must upgrade to TLS; off = development only. */
  tls: 'implicit' | 'starttls' | 'off';
}

/** Brevo's SMTP relay. Render free blocks 25 / 465 / 587, so staging uses 2525 (Brevo supports it with STARTTLS). */
const BREVO_HOST = 'smtp-relay.brevo.com';
const BREVO_DEFAULT_PORT = 2525;

export interface CaptchaKeys {
  siteKey: string;
  secretKey: string;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

const ENVIRONMENTS: readonly AppEnvironment[] = ['development', 'staging', 'production'];

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const environment = (env.APP_ENV ?? 'development') as AppEnvironment;
  if (!ENVIRONMENTS.includes(environment)) {
    throw new Error(`APP_ENV must be one of ${ENVIRONMENTS.join(', ')}`);
  }

  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid port number');
  }

  // Staging / live must have every required setting; one error lists all missing names (never a value).
  if (environment !== 'development') requireForDeploy(env);

  const corsOrigins = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  for (const origin of corsOrigins) {
    const url = parseUrl(origin, 'CORS_ORIGINS');
    if (environment !== 'development' && url.protocol !== 'https:') {
      throw new Error('CORS_ORIGINS must use https outside development');
    }
  }

  // API docs are on by default in development and staging, off in production unless switched on.
  const apiDocs = env.API_DOCS ? env.API_DOCS === 'true' : environment !== 'production';

  const version = env.APP_VERSION ?? 'dev';

  const trustProxyHops = Number(env.TRUST_PROXY_HOPS ?? 1);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
    throw new Error('TRUST_PROXY_HOPS must be a number from 0 to 5');
  }

  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const protocol = parseUrl(databaseUrl, 'DATABASE_URL').protocol;
  if (protocol !== 'postgresql:' && protocol !== 'postgres:') {
    throw new Error('DATABASE_URL must be a postgresql:// URL');
  }
  const ssl = (env.DATABASE_SSL ?? 'verify') as DatabaseSsl;
  if (ssl !== 'verify' && ssl !== 'off') throw new Error('DATABASE_SSL must be verify or off');
  // Without TLS only on a developer machine / CI, or inside the private Docker network of one server.
  if (ssl === 'off' && environment !== 'development' && !insideDocker(new URL(databaseUrl))) {
    throw new Error('DATABASE_SSL=off is only allowed in development or for a database in the same Docker network');
  }
  const poolMax = Number(env.DATABASE_POOL_MAX ?? 5);
  if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 50) {
    throw new Error('DATABASE_POOL_MAX must be a number from 1 to 50');
  }

  // Development falls back to a fixed key so a fresh checkout runs; everywhere else a real secret is required.
  const hashSecret = env.HASH_SECRET ?? (environment === 'development' ? 'development-only-hash-secret-0123456789' : '');
  if (hashSecret.length < 32) throw new Error('HASH_SECRET must be set (at least 32 characters)');

  return {
    environment,
    port,
    corsOrigins,
    apiDocs,
    version,
    trustProxyHops,
    trustCloudflareIp: env.TRUST_CF_CONNECTING_IP === 'true',
    database: { url: databaseUrl, ssl, poolMax },
    hashSecret,
    email: {
      smtp: loadSmtp(env, environment),
      brevo: loadBrevo(env),
    },
    rateLimits: loadRateLimits(env),
    captcha: {
      turnstile: loadKeys(env, 'TURNSTILE'),
      recaptcha: loadKeys(env, 'RECAPTCHA'),
    },
    google: loadGoogle(env, environment),
    support: loadSupport(env),
    versionPolicy: loadVersionPolicy(env),
    superAdminEmail: loadSuperAdminEmail(env),
    sentryDsn: loadSentryDsn(env),
    translation: loadTranslation(env, environment),
    azureTranslate: loadAzureTranslate(env, environment),
    storage: loadStorage(env, environment),
    maps: loadMaps(env, environment),
  };
}

/** GEMINI_API_KEY is optional; the address can be another one only on a developer machine / in tests. */
function loadTranslation(env: NodeJS.ProcessEnv, environment: AppEnvironment): TranslationConfig | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return { apiKey, url: (environment === 'development' && env.GEMINI_API_URL) || GEMINI_URL };
}

function loadAzureTranslate(env: NodeJS.ProcessEnv, environment: AppEnvironment): AzureTranslateConfig | null {
  const [apiKey, region] = ['AZURE_TRANSLATE_KEY', 'AZURE_TRANSLATE_REGION'].map((n) => env[n]?.trim());
  if (!apiKey || !region) return null;
  return { apiKey, region, url: (environment === 'development' && env.AZURE_TRANSLATE_URL) || 'https://api.cognitive.microsofttranslator.com' };
}

/** OLA_MAPS_API_KEY; GOOGLE_MAPS_BROWSER_KEY + GOOGLE_MAPS_SERVER_KEY. All optional (owner, 25/12/2026: a missing key never stops a deploy). */
function loadMaps(env: NodeJS.ProcessEnv, environment: AppEnvironment): AppConfig['maps'] {
  // Other addresses only on a developer machine / in tests.
  const at = (name: string, usual: string) => (environment === 'development' && env[name]) || usual;
  const [ola, browserKey, serverKey] = ['OLA_MAPS_API_KEY', 'GOOGLE_MAPS_BROWSER_KEY', 'GOOGLE_MAPS_SERVER_KEY'].map((n) => env[n]?.trim());
  return {
    ola: ola ? { apiKey: ola, url: at('OLA_MAPS_URL', 'https://api.olamaps.io') } : null,
    google: browserKey && serverKey ? { browserKey, serverKey, tilesUrl: at('GOOGLE_TILES_URL', 'https://tile.googleapis.com'), placesUrl: at('GOOGLE_PLACES_URL', 'https://places.googleapis.com') } : null,
    free: { tilesUrl: 'https://tile.openstreetmap.org', searchUrl: at('FREE_SEARCH_URL', 'https://nominatim.openstreetmap.org'), clientName: env.MAP_CLIENT_NAME?.trim() || 'property-website-map/1.0' },
  };
}

function loadStorage(env: NodeJS.ProcessEnv, environment: AppEnvironment): StorageConfig | null {
  const [endpoint, region, accessKeyId, secretAccessKey] = ['S3_ENDPOINT', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'].map((n) => env[n]?.trim());
  if (!endpoint || !region || !accessKeyId || !secretAccessKey || !URL.canParse(endpoint)) return null;
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (environment === 'development' || insideDocker(url)))) return null;
  return { endpoint: endpoint.replace(/\/+$/, ''), region, accessKeyId, secretAccessKey, bucket: env.S3_BUCKET?.trim() || 'aangan-files' };
}

/** A Sentry DSN looks like https://<public key>@<host>/<project number>. Anything else stops the start. */
function loadSentryDsn(env: NodeJS.ProcessEnv): string | null {
  const value = env.SENTRY_DSN?.trim();
  if (!value) return null;
  const url = parseUrl(value, 'SENTRY_DSN');
  if (url.protocol !== 'https:' || !url.username || !/^\/\d+$/.test(url.pathname)) {
    throw new Error('SENTRY_DSN is not a Sentry DSN (copy "DSN" from Sentry > Project Settings > Client Keys)');
  }
  return value;
}

/**
 * Settings staging / live cannot run without (owner rule 15 Dec: missing = the deploy fails with the names).
 * Email: Brevo or the own domain server, at least one complete set. Captcha: Turnstile (V5-25, ON now). Google login.
 */
function requireForDeploy(env: NodeJS.ProcessEnv): void {
  const has = (names: readonly string[]) => names.every((n) => env[n]);
  const missing = [
    'DATABASE_URL',
    'HASH_SECRET',
    'TURNSTILE_SITE_KEY',
    'TURNSTILE_SECRET_KEY',
    ...GOOGLE_NAMES,
  ].filter((n) => !env[n]);
  const brevo = ['BREVO_SMTP_LOGIN', 'BREVO_SMTP_KEY', 'BREVO_FROM'];
  const ownSmtp = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'];
  if (!has(brevo) && !has(ownSmtp)) {
    // Point at the set that was started; with neither started, at Brevo (staging).
    const started = ownSmtp.some((n) => env[n]) ? ownSmtp : brevo;
    missing.push(...started.filter((n) => !env[n]));
  }
  if (missing.length > 0) throw new Error(`Missing settings: ${missing.join(', ')}`);
}

/**
 * The own server (28/12/2026): database and storage stand beside the API in one private Docker network, where a program is
 * called by a plain name ("aangan-db"). A name without a dot does not exist on the internet, so nothing leaves the server.
 */
function insideDocker(url: URL): boolean {
  return /^[a-z][a-z0-9-]*$/i.test(url.hostname) && url.hostname !== 'localhost';
}

/** URL check whose error names the setting but never shows its value (a database URL holds a password). */
function parseUrl(value: string, name: string): URL {
  try {
    return new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL`);
  }
}

function loadSmtp(env: NodeJS.ProcessEnv, environment: AppEnvironment): SmtpConfig | null {
  const names = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'] as const;
  const given = names.filter((n) => env[n]);
  if (given.length === 0) return null;
  const missing = names.filter((n) => !env[n]);
  if (missing.length > 0) throw new Error(`SMTP is half set up: also set ${missing.join(', ')}`);

  const port = Number(env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('SMTP_PORT must be a valid port number');
  // TLS from the port (465 = implicit, others = STARTTLS required); SMTP_TLS can set it for unusual servers (e.g. 2525).
  const tlsSetting = env.SMTP_TLS ?? (port === 465 ? 'implicit' : 'starttls');
  if (tlsSetting !== 'implicit' && tlsSetting !== 'starttls' && tlsSetting !== 'off') {
    throw new Error('SMTP_TLS must be implicit, starttls or off');
  }
  const tls: SmtpConfig['tls'] = tlsSetting;
  // Codes must never travel unencrypted, except to a local test mail server on a developer machine.
  if (tls === 'off' && environment !== 'development') throw new Error('SMTP_TLS=off is only allowed in development');
  return {
    host: env.SMTP_HOST as string,
    port,
    user: env.SMTP_USER as string,
    password: env.SMTP_PASSWORD as string,
    from: sender(env, 'SMTP_FROM'),
    tls,
  };
}

/** Brevo: only the SMTP login, the SMTP key and the sender are needed; the server is always Brevo's relay. */
function loadBrevo(env: NodeJS.ProcessEnv): SmtpConfig | null {
  const names = ['BREVO_SMTP_LOGIN', 'BREVO_SMTP_KEY', 'BREVO_FROM'] as const;
  const given = names.filter((n) => env[n]);
  if (given.length === 0) return null;
  const missing = names.filter((n) => !env[n]);
  if (missing.length > 0) throw new Error(`Brevo is half set up: also set ${missing.join(', ')}`);
  const port = Number(env.BREVO_SMTP_PORT ?? BREVO_DEFAULT_PORT);
  if (![2525, 587, 465].includes(port)) throw new Error('BREVO_SMTP_PORT must be 2525, 587 or 465');
  return {
    host: BREVO_HOST,
    port,
    user: env.BREVO_SMTP_LOGIN as string,
    password: env.BREVO_SMTP_KEY as string,
    from: sender(env, 'BREVO_FROM'),
    // Codes always travel encrypted: TLS from the first byte on 465, a required STARTTLS upgrade otherwise.
    tls: port === 465 ? 'implicit' : 'starttls',
  };
}

function sender(env: NodeJS.ProcessEnv, name: 'SMTP_FROM' | 'BREVO_FROM'): string {
  const from = env[name] as string;
  if (!/^[^<>]*<?[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+>?$/.test(from)) {
    throw new Error(`${name} must be an email address, e.g. Aangan <no-reply@example.com>`);
  }
  return from;
}

function loadKeys(env: NodeJS.ProcessEnv, prefix: 'TURNSTILE' | 'RECAPTCHA'): CaptchaKeys | null {
  const siteKey = env[`${prefix}_SITE_KEY`];
  const secretKey = env[`${prefix}_SECRET_KEY`];
  if (!siteKey && !secretKey) return null;
  if (!siteKey || !secretKey) throw new Error(`Set both ${prefix}_SITE_KEY and ${prefix}_SECRET_KEY`);
  return { siteKey, secretKey };
}

const GOOGLE_NAMES = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'] as const;

function loadGoogle(env: NodeJS.ProcessEnv, environment: AppEnvironment): GoogleConfig | null {
  const given = GOOGLE_NAMES.filter((n) => env[n]);
  if (given.length === 0) return null;
  const missing = GOOGLE_NAMES.filter((n) => !env[n]);
  if (missing.length > 0) throw new Error(`Google login is half set up: also set ${missing.join(', ')}`);
  const clientId = (env.GOOGLE_CLIENT_ID as string).trim();
  // A Google "Web application" client id always ends like this; catches a pasted secret or project id early.
  if (environment !== 'development' && !clientId.endsWith('.apps.googleusercontent.com')) {
    throw new Error('GOOGLE_CLIENT_ID must be the Client ID ending in .apps.googleusercontent.com');
  }
  const redirect = parseUrl(env.GOOGLE_REDIRECT_URI as string, 'GOOGLE_REDIRECT_URI');
  if (!redirect.pathname.endsWith('/api/v1/auth/google/callback')) {
    throw new Error('GOOGLE_REDIRECT_URI must end with /api/v1/auth/google/callback');
  }
  if (environment !== 'development' && redirect.protocol !== 'https:') {
    throw new Error('GOOGLE_REDIRECT_URI must use https outside development');
  }
  // Only a developer machine / E2E may point at a local stand-in for Google's addresses.
  const overrides = environment === 'development';
  return {
    clientId,
    clientSecret: (env.GOOGLE_CLIENT_SECRET as string).trim(),
    redirectUri: redirect.toString(),
    authUrl: (overrides && env.GOOGLE_AUTH_URL) || GOOGLE_AUTH_URL,
    tokenUrl: (overrides && env.GOOGLE_TOKEN_URL) || GOOGLE_TOKEN_URL,
  };
}

const SUPPORT_NUMBER = /^\+91[6-9]\d{9}$/;

/** SUPPORT_PHONE (and SUPPORT_WHATSAPP, default the same) as +91 and 10 digits. Optional; a wrong value stops the start. */
function loadSupport(env: NodeJS.ProcessEnv): AppConfig['support'] {
  const read = (name: string): string | null => {
    const value = env[name]?.trim().replace(/[\s-]/g, '');
    if (!value) return null;
    if (!SUPPORT_NUMBER.test(value)) throw new Error(`${name} must look like +919876543210`);
    return value;
  };
  const phone = read('SUPPORT_PHONE');
  return { phone, whatsapp: read('SUPPORT_WHATSAPP') ?? phone };
}

/** APP_MIN_BUILD / APP_BLOCKED_VERSIONS (both optional). A wrong value stops the start, never silently ignored. */
function loadVersionPolicy(env: NodeJS.ProcessEnv): AppConfig['versionPolicy'] {
  const min = env.APP_MIN_BUILD?.trim();
  if (min && !/^\d{1,14}$/.test(min)) throw new Error('APP_MIN_BUILD must be a number like 202612171530');
  const blocked = (env.APP_BLOCKED_VERSIONS ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  if (blocked.some((v) => !/^[A-Za-z0-9._-]{1,40}$/.test(v))) throw new Error('APP_BLOCKED_VERSIONS must be version ids separated by commas');
  return { minBuild: min ? Number(min) : 0, blocked };
}

/** SUPER_ADMIN_EMAIL: the owner's email for the first Super Admin account. Optional; a wrong value stops the start. */
function loadSuperAdminEmail(env: NodeJS.ProcessEnv): string | null {
  const value = env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!value) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 254) throw new Error('SUPER_ADMIN_EMAIL must be an email address');
  return value;
}
