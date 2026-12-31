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
