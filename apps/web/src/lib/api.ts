import { CLOSED_EVENT, CLOSED_NOW, WORD_EVENT } from './closed-now';
import { personActive } from './activity';
import { noteError } from './last-error';

// The website talks only to its own address: /api/v1/* is forwarded to the API (one origin, first-party cookies).
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: { code?: string; retryAfterSeconds?: number; attemptsLeft?: number; word?: string } };

/** A change of the member's own (or of Super Admin): these take the key, so they may be sent once more. */
const TWICE = /^\/(account|admin|customer|my-listings|my-tickets|tickets|news)(\/|$)/;
export const SOFT = { 'X-Aangan-Answer': 'soft' };

export function isRefusal(data: unknown): data is { refused: true; statusCode: number; code?: string } {
  return typeof data === 'object' && data !== null && (data as { refused?: unknown }).refused === true;
}

/** Super Admin blocked this internet connection (Phase 10.4): one plain page instead of errors everywhere. Only /login stays, for himself. */
const STOPPED = '/stopped';
function stopped(why = ''): void {
  const { pathname } = window.location;
  if (pathname !== STOPPED && !pathname.startsWith('/login')) window.location.replace(STOPPED + why);
}
/** Sent by the screen itself, nobody tapped anything. */
const BY_ITSELF = /\/(seen|opened|check)$/;

/** The login is another one now: locked after 30 minutes, or the test session or the look is over. AppGate asks who it is. */
const LOGIN_CHANGED = new Set(['LOCKED', 'TEST_OVER', 'LOOK_OVER']);
/** Staff look at the screens of a member and tapped something that changes: nothing was done (Phase 9.6). */
export const LOOK_ONLY_EVENT = 'aangan:look-only';
function refused<T>(status: number, error: { code?: string; word?: string }, change: boolean, path: string): ApiResult<T> {
  if (error.code === 'LOOK_ONLY') {
    if (change) window.dispatchEvent(new Event(LOOK_ONLY_EVENT));
    return { ok: false, status, error };
  }
  if (error.code === 'IP_BLOCKED') stopped();
  if (error.code === 'MAINTENANCE') stopped('?why=care');
  if (change && CLOSED_NOW.some((code) => code === error.code) && !BY_ITSELF.test(path)) window.dispatchEvent(new CustomEvent(CLOSED_EVENT, { detail: error.code }));
  if (error.code === 'WORD_NOT_ALLOWED' && error.word) window.dispatchEvent(new CustomEvent(WORD_EVENT, { detail: error.word }));
  noteError(status, error);
  if (error.code && LOGIN_CHANGED.has(error.code)) window.dispatchEvent(new Event('aangan:profile'));
  return { ok: false, status, error };
}

/** A random UUID v4, also where crypto.randomUUID is missing (plain http on a local network). */
export function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export async function api<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<ApiResult<T>> {
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = init.body === undefined ? { ...SOFT } : { ...SOFT, 'Content-Type': 'application/json' };
  // Sent by the screen itself, nobody is there: the server answers, but the login is not kept alive by it (V5-24).
  if (!personActive()) headers['X-Aangan-Background'] = '1';
  // A changing request carries one key for all its tries: if the answer is lost and we send it again, the server
  // gives the first answer back and does nothing twice (CLAUDE.md section 21 point 6).
  if (method !== 'GET') headers['Idempotency-Key'] = newKey();
  const send = () =>
    fetch(`/api/v1${path}`, {
      method,
      // "soft": a normal refusal (no account, wrong code, wait) comes as 200 + refused: true, so the browser prints no
      // red console line for it (owner, 16 Dec); it is turned back into the same refusal below.
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: 'same-origin',
    });
  let res: Response;
  try {
    res = await send();
  } catch {
    // The network dropped (phone between towers): one more try after a moment, with the same key. Only reads and the
    // member's own changes and Super Admin's (they take the key); a login step is never sent twice (a code is sent once).
    if (method !== 'GET' && !TWICE.test(path)) return { ok: false, status: 0, error: { code: 'NETWORK' } };
    try {
      await new Promise((resolve) => setTimeout(resolve, 800));
      res = await send();
    } catch {
      return { ok: false, status: 0, error: { code: 'NETWORK' } };
    }
  }
  const data: unknown = await res.json().catch(() => ({}));
  if (res.ok && isRefusal(data)) return refused(data.statusCode, data, method !== 'GET', path);
  if (res.ok) return { ok: true, data: data as T };
  return refused(res.status, (data ?? {}) as { code?: string }, method !== 'GET', path);
}
