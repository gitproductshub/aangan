import { timingSafeEqual } from 'node:crypto';
import { isBusyStatus, ProviderBusyError, withRetry } from '../common/retry.js';
import { PaymentError } from './payment.types.js';

const WAIT_MS = 8_000;

/** One request to a payment company. Its errors name the company and the status, never the keys. `fine`: also these answers are an answer. */
export async function askGateway(who: string, url: string, init: RequestInit, fine: readonly number[] = []): Promise<Response> {
  let res: Response;
  try {
    res = await withRetry(
      async () => {
        const answer = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(WAIT_MS) });
        if (isBusyStatus(answer.status)) throw new ProviderBusyError(answer.status);
        return answer;
      },
      { retryable: () => true },
    );
  } catch (error) {
    throw new PaymentError('down', error instanceof ProviderBusyError ? `${who} answered ${error.status}` : `${who} did not answer`);
  }
  if (res.ok || fine.includes(res.status)) return res;
  await res.body?.cancel().catch(() => undefined);
  throw new PaymentError(res.status === 401 || res.status === 403 ? 'keys' : 'down', `${who} answered ${res.status}`);
}

/** The same, read as JSON. An answer that is no JSON is no answer. */
export async function askJson(who: string, url: string, init: RequestInit, fine: readonly number[] = []): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await askGateway(who, url, init, fine);
  const body: unknown = await res.json().catch(() => null);
  if (typeof body !== 'object' || body === null) throw new PaymentError('down', `${who} answered without a word`);
  return { status: res.status, body: body as Record<string, unknown> };
}

/** The page of the company, and nothing else: a member is never sent to another address, whatever the answer says. */
export function pageOf(who: string, url: unknown, hosts: readonly string[]): string {
  const at = typeof url === 'string' && URL.canParse(url) ? new URL(url) : null;
  if (at?.protocol !== 'https:' || !hosts.some((host) => at.hostname === host || at.hostname.endsWith(`.${host}`))) throw new PaymentError('down', `${who} gave no page of its own`);
  return at.href;
}

/** Compared in the same time whatever is wrong with it. */
export function sameSignature(given: string | string[] | undefined, right: string): string | null {
  if (typeof given !== 'string') return null;
  const [a, b] = [Buffer.from(given), Buffer.from(right)];
  return a.length === b.length && timingSafeEqual(a, b) ? given : null;
}
