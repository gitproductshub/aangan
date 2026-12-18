import { isBusyStatus, ProviderBusyError, withRetry } from '../common/retry.js';
import { createHash } from 'node:crypto';
import { keyedHash, randomToken, sameHash } from '../common/crypto.js';
import type { KeyCheck } from '../common/key-check.js';
import type { GoogleConfig } from '../config.js';

/**
 * Google login (V3-2, V4-10; Phase 1.6): OpenID Connect "authorization code" flow, done by our server (no Google
 * script in the page, no Supabase Auth). Protections: state (CSRF), nonce (replay), PKCE S256 (a stolen code is
 * useless), a 10-minute flow cookie (httpOnly, this site only), and the client secret only in the env.
 *
 * The flow cookie holds one random seed + the Remember me choice + the start time. state, nonce and the PKCE
 * verifier are keyed hashes of that value, so nothing needs to be stored in the database and nothing can be changed
 * without the server noticing.
 */
export const GOOGLE_FLOW_SECONDS = 10 * 60;
const SEED_LENGTH = 43;
const TIME_LENGTH = 8;

export interface GoogleFlow {
  /** Value of the flow cookie. */
  cookie: string;
  /** Where the browser goes next (Google's account chooser). */
  url: string;
}

export interface GoogleIdentity {
  subject: string;
  email: string;
}

/** Why a Google login did not work; the login screen shows a sentence for each (en / hi / gu). */
export type GoogleFailure = 'GOOGLE_CANCELLED' | 'GOOGLE_FAILED' | 'GOOGLE_EMAIL_NOT_VERIFIED';

export class GoogleLoginError extends Error {
  /** reason = for the server log only (never a token, code or email). */
  constructor(
    readonly code: GoogleFailure,
    reason: string = code,
  ) {
    super(reason);
  }
}

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export class GoogleOAuth {
  readonly id = 'google';

  constructor(
    private readonly config: GoogleConfig,
    private readonly hashSecret: string,
    private readonly now: () => number = Date.now,
  ) {}

  /** A new flow: the cookie to set and Google's address to open. locale = language of Google's screen. */
  start(rememberMe: boolean, locale: string): GoogleFlow {
    const time = Math.floor(this.now() / 1000).toString(36).padStart(TIME_LENGTH, '0');
    const cookie = `${randomToken()}${rememberMe ? '1' : '0'}${time}`;
    const url = new URL(this.config.authUrl);
    url.search = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: this.derive('state', cookie),
      nonce: this.derive('nonce', cookie),
      code_challenge: createHash('sha256').update(this.derive('pkce', cookie)).digest('base64url'),
      code_challenge_method: 'S256',
      // Always show the account chooser, so a shared phone does not log in the wrong Google account by itself.
      prompt: 'select_account',
      hl: locale,
    }).toString();
    return { cookie, url: url.toString() };
  }

  /** Remember me as chosen when the flow started (null = no valid flow cookie). */
  rememberMe(cookie: string | undefined): boolean | null {
    const flow = this.parse(cookie);
    return flow ? flow.rememberMe : null;
  }

  /**
   * Google came back to the callback. Checks the flow, swaps the code for the ID token directly with Google
   * (TLS), and checks the token's claims. Throws GoogleLoginError.
   */
  async finish(input: {
    cookie: string | undefined;
    state: string | undefined;
    code: string | undefined;
    error: string | undefined;
  }): Promise<GoogleIdentity> {
    const flow = this.parse(input.cookie);
    if (!flow) throw new GoogleLoginError('GOOGLE_FAILED', 'no valid flow cookie (missing, other browser or older than 10 minutes)');
    if (!input.state || !sameHash(input.state, this.derive('state', flow.value))) {
      throw new GoogleLoginError('GOOGLE_FAILED', 'state does not match this browser');
    }
    // The member pressed "Cancel" on Google's screen (or Google refused): no login, a short message.
    if (input.error) {
      throw new GoogleLoginError(input.error === 'access_denied' ? 'GOOGLE_CANCELLED' : 'GOOGLE_FAILED', `Google answered ${input.error.slice(0, 40)}`);
    }
    if (!input.code || input.code.length > 2048) throw new GoogleLoginError('GOOGLE_FAILED', 'no code from Google');

    const idToken = await this.exchange({
      code: input.code,
      code_verifier: this.derive('pkce', flow.value),
      grant_type: 'authorization_code',
    });
    return this.readIdToken(idToken, this.derive('nonce', flow.value));
  }

  /**
   * Startup / hourly key check (owner rule 15 Dec): a made-up code makes Google answer "invalid_grant" when the
   * client id + secret are right and "invalid_client" / "unauthorized_client" when they are wrong.
   */
  async checkKeys(): Promise<KeyCheck> {
    try {
      const res = await this.post({ code: 'aangan-startup-key-check', grant_type: 'authorization_code' });
      const data = (await res.json().catch(() => ({}))) as { error?: unknown };
      if (data.error === 'invalid_client' || data.error === 'unauthorized_client') return 'wrong-keys';
      return data.error === 'invalid_grant' || res.ok ? 'ok' : 'unreachable';
    } catch {
      return 'unreachable';
    }
  }

  private async exchange(fields: Record<string, string>): Promise<string> {
    let res: Response;
    try {
      res = await this.post(fields);
    } catch {
      throw new GoogleLoginError('GOOGLE_FAILED', 'Google token endpoint not reachable');
    }
    const data = (await res.json().catch(() => ({}))) as { id_token?: unknown; error?: unknown };
    if (!res.ok || typeof data.id_token !== 'string') {
      // e.g. invalid_client = wrong GOOGLE_CLIENT_SECRET, redirect_uri_mismatch = GOOGLE_REDIRECT_URI differs from Google Cloud.
      const why = typeof data.error === 'string' ? data.error.slice(0, 40) : 'no id_token';
      throw new GoogleLoginError('GOOGLE_FAILED', `Google token endpoint answered ${res.status} ${why}`);
    }
    return data.id_token;
  }

  private post(fields: Record<string, string>): Promise<Response> {
    const body = new URLSearchParams({
      ...fields,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      redirect_uri: this.config.redirectUri,
    });
    // One more try only when Google says it is busy (429 / 5xx: the one-time code was not used); a network error after
    // sending is not repeated, because Google may already have used the code.
    return withRetry(
      async () => {
        const res = await fetch(this.config.tokenUrl, { method: 'POST', body, signal: AbortSignal.timeout(10_000) });
        if (isBusyStatus(res.status)) throw new ProviderBusyError(res.status);
        return res;
      },
      { retryable: (error) => error instanceof ProviderBusyError },
    ).catch((error: unknown) => {
      if (error instanceof ProviderBusyError) throw new GoogleLoginError('GOOGLE_FAILED', `Google token endpoint answered ${error.status}`);
      throw error;
    });
  }

  /**
   * The ID token came straight from Google's token endpoint over TLS, so (OpenID Connect Core 3.1.3.7) the TLS
   * check stands in for the signature check. Claims checked: issuer, audience (our client id), expiry, nonce,
   * a verified email.
   */
  private readIdToken(idToken: string, nonce: string): GoogleIdentity {
    let claims: Record<string, unknown>;
    try {
      const part = idToken.split('.')[1] ?? '';
      claims = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new GoogleLoginError('GOOGLE_FAILED', 'ID token cannot be read');
    }
    const aud = claims.aud;
    const audOk = aud === this.config.clientId || (Array.isArray(aud) && aud.includes(this.config.clientId));
    const nowSeconds = this.now() / 1000;
    if (
      !GOOGLE_ISSUERS.includes(String(claims.iss)) ||
      !audOk ||
      typeof claims.exp !== 'number' ||
      claims.exp < nowSeconds - 60 ||
      typeof claims.nonce !== 'string' ||
      !sameHash(claims.nonce, nonce) ||
      typeof claims.sub !== 'string' ||
      claims.sub.length === 0 ||
      claims.sub.length > 255 ||
      typeof claims.email !== 'string'
    ) {
      throw new GoogleLoginError('GOOGLE_FAILED', 'ID token claims refused (issuer, audience, expiry, nonce or account)');
    }
    if (claims.email_verified !== true) throw new GoogleLoginError('GOOGLE_EMAIL_NOT_VERIFIED');
    return { subject: claims.sub, email: claims.email.trim().toLowerCase() };
  }

  private parse(cookie: string | undefined): { value: string; rememberMe: boolean } | null {
    if (!cookie || cookie.length !== SEED_LENGTH + 1 + TIME_LENGTH) return null;
    const flag = cookie[SEED_LENGTH];
    const started = parseInt(cookie.slice(SEED_LENGTH + 1), 36);
    const age = this.now() / 1000 - started;
    if ((flag !== '0' && flag !== '1') || !Number.isFinite(started) || age < -60 || age > GOOGLE_FLOW_SECONDS) return null;
    return { value: cookie, rememberMe: flag === '1' };
  }

  private derive(purpose: 'state' | 'nonce' | 'pkce', cookie: string): string {
    return keyedHash(this.hashSecret, `google-${purpose}`, cookie);
  }
}
