import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

/**
 * What every log line, audit row and error report of one request shares (CLAUDE.md section 20 point 3): a request ID
 * and, once the session is checked, who is asking. Never personal data (no email, phone, IP).
 */
export interface RequestContext {
  requestId: string;
  userId?: string;
  role?: string;
  /** Somebody looks at the screens of a member (Phase 9.6), and by which look: the database only reads, and shuts what is private. */
  looking?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** The context of the request this code runs for, if any (background work has none). */
export function currentRequest(): RequestContext | undefined {
  return storage.getStore();
}

/** Called by the session check: from here on, logs and audit rows of this request name the member. */
export function setRequestMember(userId: string, role: string, looking?: string): void {
  const store = storage.getStore();
  if (store) {
    store.userId = userId;
    store.role = role;
    if (looking) store.looking = looking;
  }
}

// A request ID from the proxy in front (Render / Cloudflare / the website) is kept only if it looks like one.
const INCOMING_ID = /^[A-Za-z0-9-]{8,64}$/;

interface HttpRequest {
  headers: Record<string, string | string[] | undefined>;
}
interface HttpResponse {
  setHeader(name: string, value: string): void;
}

/** Express middleware: one request ID per request, also sent back as X-Request-Id (support can ask for it). */
export function requestContext(req: HttpRequest, res: HttpResponse, next: () => void): void {
  const incoming = req.headers['x-request-id'];
  const requestId = typeof incoming === 'string' && INCOMING_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', requestId);
  storage.run({ requestId }, next);
}
