import type { KeyCheck } from '../common/key-check.js';
import type { AzureTranslateConfig } from '../config.js';
import { inParts } from './parts.js';
import type { TargetLanguage, TranslationAdapter } from './translation.types.js';

/** Microsoft's limits for one request: 25 texts, 5,000 letters (learn.microsoft.com, Translator v3 "translate"). */
const MAX_PIECES = 25;
const MAX_LETTERS = 4_500;
const WAIT_MS = 25_000;

/** Microsoft Azure Translator (V5; owner, 23/12/2026: a second company beside Google). Its key, and the region the key belongs to. */
export class AzureAdapter implements TranslationAdapter {
  readonly id = 'azure' as const;

  constructor(private readonly config: AzureTranslateConfig) {}

  async translate(html: string[], target: TargetLanguage): Promise<string[]> {
    const parts = await Promise.all(inParts(html, MAX_PIECES, MAX_LETTERS).map((part) => this.part(part, target)));
    return parts.flat();
  }

  /** No text is sent, so it costs nothing: Microsoft looks at the key first. */
  async checkKeys(): Promise<KeyCheck> {
    try {
      const { status } = await this.ask([], 'hi');
      return status === 401 || status === 403 ? 'wrong-keys' : status === 429 || status >= 500 ? 'unreachable' : 'ok';
    } catch {
      return 'unreachable';
    }
  }

  private async part(part: string[], target: TargetLanguage): Promise<string[]> {
    const res = await this.ask(part, target);
    // Only the number, never our text or the key.
    if (!res.ok) throw new Error(`Azure answered ${res.status}`);
    const answer = (await res.json()) as { translations?: { text?: unknown }[] }[];
    const texts = Array.isArray(answer) ? answer.map((a) => a.translations?.[0]?.text) : [];
    if (texts.length !== part.length || !texts.every((t): t is string => typeof t === 'string')) throw new Error('unknown answer');
    return texts;
  }

  private ask(texts: string[], target: TargetLanguage): Promise<Response> {
    return fetch(`${this.config.url}/translate?api-version=3.0&from=en&to=${target}&textType=html`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Ocp-Apim-Subscription-Key': this.config.apiKey, 'Ocp-Apim-Subscription-Region': this.config.region },
      body: JSON.stringify(texts.map((Text) => ({ Text }))),
      signal: AbortSignal.timeout(WAIT_MS),
    });
  }
}
