import type { KeyCheck } from '../common/key-check.js';

/** The languages Aangan has besides English. */
export type TargetLanguage = 'hi' | 'gu';

/** The companies Super Admin can choose; "off" = no translation, he writes all three languages himself. */
export const TRANSLATION_PROVIDERS = ['gemini', 'azure', 'off'] as const;
export type TranslationProviderId = (typeof TRANSLATION_PROVIDERS)[number];

/** One translation provider. A new one later = only a new adapter, like captcha, email and payment. */
export interface TranslationAdapter {
  readonly id: Exclude<TranslationProviderId, 'off'>;
  /** English HTML pieces in, the same number of pieces out in the same order. Throws when it did not work. */
  translate(html: string[], target: TargetLanguage): Promise<string[]>;
  checkKeys(): Promise<KeyCheck>;
}

/** Why there is no translation now; the screen has a short line for each (en / hi / gu). */
export type TranslationProblem = 'TRANSLATE_OFF' | 'TRANSLATE_LIMIT' | 'TRANSLATE_FAILED';

export class TranslationError extends Error {
  constructor(readonly code: TranslationProblem) {
    super(code);
  }
}
