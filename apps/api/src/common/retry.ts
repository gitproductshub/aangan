/**
 * One more try for an outside service (CLAUDE.md section 21 point 6: timeout + retry on every outside call). Each try
 * has its own timeout (set by the caller); between tries a short wait. Only errors the caller marks as passing
 * (network down, provider busy) are tried again; a clear "no" (wrong key, wrong code) is never repeated.
 */
export async function withRetry<T>(
  work: (attempt: number) => Promise<T>,
  options: { tries?: number; waitMs?: number; retryable: (error: unknown) => boolean },
): Promise<T> {
  const tries = options.tries ?? 2;
  for (let attempt = 1; ; attempt++) {
    try {
      return await work(attempt);
    } catch (error) {
      if (attempt >= tries || !options.retryable(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, (options.waitMs ?? 300) * attempt));
    }
  }
}

/** Thrown for an answer worth one more try (HTTP 429 / 5xx from the provider). */
export class ProviderBusyError extends Error {
  constructor(readonly status: number) {
    super(`provider answered ${status}`);
  }
}

export const isBusyStatus = (status: number): boolean => status === 429 || status >= 500;
