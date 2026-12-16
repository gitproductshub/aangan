import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config.js';
import { GoogleLoginError, GoogleOAuth } from './google-oauth.js';

const CLIENT = '123-abc.apps.googleusercontent.com';
const config = {
  clientId: CLIENT,
  clientSecret: 'secret-only-in-env',
  redirectUri: 'https://aangan.example/api/v1/auth/google/callback',
  authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
};
const SECRET = 'test-hash-secret-0123456789-0123456789';

const idToken = (claims: Record<string, unknown>) =>
  `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;

function stubToken(answer: (body: URLSearchParams) => { status?: number; json: unknown }) {
  const fetchMock = vi.fn(async (_url: string, init: { body: URLSearchParams }) => {
    const a = answer(init.body);
    return new Response(JSON.stringify(a.json), { status: a.status ?? 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Google login (Phase 1.6): flow checks', () => {
  afterEach(() => vi.unstubAllGlobals());

  const google = (now = Date.now) => new GoogleOAuth(config, SECRET, now);

  it('start: Google address with state, nonce, PKCE S256, account chooser and language; cookie keeps Remember me', () => {
    const flow = google().start(true, 'hi');
    const url = new URL(flow.url);
    expect(url.origin + url.pathname).toBe(config.authUrl);
    const p = url.searchParams;
    expect(p.get('client_id')).toBe(CLIENT);
    expect(p.get('redirect_uri')).toBe(config.redirectUri);
    expect(p.get('response_type')).toBe('code');
    expect(p.get('scope')).toBe('openid email profile');
    expect(p.get('code_challenge_method')).toBe('S256');
    expect(p.get('prompt')).toBe('select_account');
    expect(p.get('hl')).toBe('hi');
    expect(p.get('state')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(p.get('nonce')).not.toBe(p.get('state'));
    // The secret never goes to the browser.
    expect(flow.url).not.toContain(config.clientSecret);
    expect(flow.cookie).toMatch(/^[A-Za-z0-9_-]{52}$/);
    expect(google().rememberMe(flow.cookie)).toBe(true);
    expect(google().rememberMe(google().start(false, 'en').cookie)).toBe(false);
  });

  it('finish: swaps the code with the PKCE verifier and returns the verified Google account', async () => {
    const flow = google().start(false, 'en');
    const p = new URL(flow.url).searchParams;
    const fetchMock = stubToken((body) => {
      // The verifier really matches the challenge sent to Google.
      const challenge = createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url');
      expect(challenge).toBe(p.get('code_challenge'));
      expect(body.get('client_secret')).toBe(config.clientSecret);
      expect(body.get('code')).toBe('the-code');
      return {
        json: {
          id_token: idToken({
            iss: 'https://accounts.google.com',
            aud: CLIENT,
            exp: Date.now() / 1000 + 300,
            nonce: p.get('nonce'),
            sub: '1098',
            email: 'Ramesh@Gmail.com',
            email_verified: true,
          }),
        },
      };
    });
    const who = await google().finish({ cookie: flow.cookie, state: p.get('state') ?? '', code: 'the-code', error: undefined });
    expect(who).toEqual({ subject: '1098', email: 'ramesh@gmail.com' });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('refuses: no / other / old flow cookie, wrong state, cancel, wrong audience / nonce / issuer, unverified email', async () => {
    const g = google();
    const flow = g.start(false, 'en');
    const p = new URL(flow.url).searchParams;
    const state = p.get('state') ?? '';
    const fail = async (input: Parameters<GoogleOAuth['finish']>[0], code: string) => {
      await expect(g.finish(input)).rejects.toMatchObject({ code });
    };
    await fail({ cookie: undefined, state, code: 'c', error: undefined }, 'GOOGLE_FAILED');
    await fail({ cookie: g.start(false, 'en').cookie, state, code: 'c', error: undefined }, 'GOOGLE_FAILED');
    await fail({ cookie: flow.cookie, state: 'x'.repeat(43), code: 'c', error: undefined }, 'GOOGLE_FAILED');
    await fail({ cookie: flow.cookie, state, code: undefined, error: 'access_denied' }, 'GOOGLE_CANCELLED');
    const late = google(() => Date.now() + 11 * 60_000);
    await expect(late.finish({ cookie: flow.cookie, state, code: 'c', error: undefined })).rejects.toBeInstanceOf(GoogleLoginError);

    const good = { iss: 'accounts.google.com', aud: CLIENT, exp: Date.now() / 1000 + 300, nonce: p.get('nonce'), sub: '1', email: 'a@gmail.com', email_verified: true };
    for (const [claims, code] of [
      [{ ...good, aud: 'someone-else' }, 'GOOGLE_FAILED'],
      [{ ...good, nonce: 'replayed' }, 'GOOGLE_FAILED'],
      [{ ...good, iss: 'https://evil.example' }, 'GOOGLE_FAILED'],
      [{ ...good, exp: Date.now() / 1000 - 3600 }, 'GOOGLE_FAILED'],
      [{ ...good, email_verified: false }, 'GOOGLE_EMAIL_NOT_VERIFIED'],
    ] as const) {
      stubToken(() => ({ json: { id_token: idToken(claims) } }));
      await fail({ cookie: flow.cookie, state, code: 'c', error: undefined }, code);
    }
    stubToken(() => ({ status: 400, json: { error: 'invalid_grant' } }));
    await fail({ cookie: flow.cookie, state, code: 'c', error: undefined }, 'GOOGLE_FAILED');
  });

  it('key check: invalid_grant = keys ok, invalid_client = wrong keys, network = unreachable', async () => {
    stubToken(() => ({ status: 400, json: { error: 'invalid_grant' } }));
    expect(await google().checkKeys()).toBe('ok');
    stubToken(() => ({ status: 401, json: { error: 'invalid_client' } }));
    expect(await google().checkKeys()).toBe('wrong-keys');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    expect(await google().checkKeys()).toBe('unreachable');
  });
});

describe('Google login settings', () => {
  const base = { DATABASE_URL: 'postgresql://x@localhost/x', DATABASE_SSL: 'off' };
  const google = {
    GOOGLE_CLIENT_ID: CLIENT,
    GOOGLE_CLIENT_SECRET: 's',
    GOOGLE_REDIRECT_URI: 'https://aangan.example/api/v1/auth/google/callback',
  };
  const deploy = {
    ...base,
    DATABASE_SSL: 'verify',
    APP_ENV: 'staging',
    HASH_SECRET: 'h'.repeat(40),
    TURNSTILE_SITE_KEY: 'a',
    TURNSTILE_SECRET_KEY: 'b',
    BREVO_SMTP_LOGIN: 'l',
    BREVO_SMTP_KEY: 'k',
    BREVO_FROM: 'Aangan <no-reply@example.com>',
  };

  it('staging / live cannot start without Google (names only), and refuse a wrong-looking value', () => {
    expect(() => loadConfig(deploy)).toThrow('Missing settings: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI');
    expect(loadConfig({ ...deploy, ...google }).google?.tokenUrl).toBe('https://oauth2.googleapis.com/token');
    expect(() => loadConfig({ ...deploy, ...google, GOOGLE_CLIENT_ID: 'GOCSPX-secret' })).toThrow('GOOGLE_CLIENT_ID must be');
    expect(() => loadConfig({ ...deploy, ...google, GOOGLE_REDIRECT_URI: 'https://aangan.example/login' })).toThrow(
      'GOOGLE_REDIRECT_URI must end with /api/v1/auth/google/callback',
    );
    expect(() => loadConfig({ ...deploy, ...google, GOOGLE_REDIRECT_URI: 'http://aangan.example/api/v1/auth/google/callback' })).toThrow(
      'https',
    );
  });

  it('only a developer machine may use a local stand-in for Google; half set up = clear error', () => {
    const local = { GOOGLE_AUTH_URL: 'http://127.0.0.1:9/auth', GOOGLE_TOKEN_URL: 'http://127.0.0.1:9/token' };
    expect(loadConfig({ ...base, ...google, ...local }).google?.tokenUrl).toBe(local.GOOGLE_TOKEN_URL);
    expect(loadConfig({ ...deploy, ...google, ...local }).google?.tokenUrl).toBe('https://oauth2.googleapis.com/token');
    expect(loadConfig(base).google).toBeNull();
    expect(() => loadConfig({ ...base, GOOGLE_CLIENT_ID: CLIENT })).toThrow('Google login is half set up');
  });
});
