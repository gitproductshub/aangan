import type { KeyCheck } from '../common/key-check.js';
import { isBusyStatus, ProviderBusyError, withRetry } from '../common/retry.js';
import type { TranslationConfig } from '../config.js';
import type { TargetLanguage, TranslationAdapter } from './translation.types.js';

// Google takes at most 128 pieces and 30,000 letters in one request.
const MAX_PIECES = 100;
const MAX_LETTERS = 20_000;
const WAIT_MS = 6_000;

/** Google Cloud Translation, Basic (v2). https://cloud.google.com/translate/docs/reference/rest/v2/translate */
export class GoogleTranslateAdapter implements TranslationAdapter {
  readonly id = 'google-translate';

  constructor(private readonly config: TranslationConfig) {}

  async translate(html: string[], target: TargetLanguage): Promise<string[]> {
    const parts = await Promise.all(inParts(html).map((q) => this.ask(q, target)));
    return parts.flat();
  }

  /** The list of languages costs nothing and needs the same key. */
  async checkKeys(): Promise<KeyCheck> {
    try {
      const res = await fetch(`${this.config.url}/languages?target=en`, { headers: this.headers(), signal: AbortSignal.timeout(WAIT_MS) });
      if (res.ok) return 'ok';
      return isBusyStatus(res.status) ? 'unreachable' : 'wrong-keys';
    } catch {
      return 'unreachable';
    }
  }

  private async ask(q: string[], target: TargetLanguage): Promise<string[]> {
    const res = await withRetry(
      async () => {
        const answer = await fetch(this.config.url, {
          method: 'POST',
          headers: { ...this.headers(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ q, source: 'en', target, format: 'html' }),
          signal: AbortSignal.timeout(WAIT_MS),
        });
        if (isBusyStatus(answer.status)) throw new ProviderBusyError(answer.status);
        return answer;
      },
      { retryable: () => true },
    );
    // For the log: Google's short reason (API_KEY_INVALID, SERVICE_DISABLED ...), never its message or our text.
    if (!res.ok) throw new Error(`Google Translation answered ${res.status} ${await reasonOf(res)}`);
    const body = (await res.json()) as { data?: { translations?: { translatedText?: unknown }[] } };
    const texts = (body.data?.translations ?? []).map((t) => t.translatedText);
    if (texts.length !== q.length || !texts.every((t) => typeof t === 'string')) throw new Error('Google Translation gave an unknown answer');
    return texts;
  }

  private headers(): Record<string, string> {
    return { 'X-Goog-Api-Key': this.config.apiKey };
  }
}

function inParts(html: string[]): string[][] {
  const parts: string[][] = [];
  let letters = 0;
  for (const piece of html) {
    const last = parts.at(-1);
    if (last && last.length < MAX_PIECES && letters + piece.length <= MAX_LETTERS) {
      last.push(piece);
      letters += piece.length;
    } else {
      parts.push([piece]);
      letters = piece.length;
    }
  }
  return parts;
}

async function reasonOf(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: unknown }[]; details?: { reason?: unknown }[] } };
  const reason = body.error?.details?.find((d) => d.reason)?.reason ?? body.error?.errors?.[0]?.reason;
  return typeof reason === 'string' ? reason.slice(0, 40) : '';
}
