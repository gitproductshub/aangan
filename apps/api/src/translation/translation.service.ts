import { Inject, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { toHtml, toText } from './markup.js';
import { type TargetLanguage, type TranslationAdapter, TranslationError } from './translation.types.js';

export const TRANSLATION_ADAPTER = Symbol('TRANSLATION_ADAPTER');

/** Our own limit per month: far more than the texts need, and a brake if a key ever gets a bill behind it (section 14). */
export const FREE_LETTERS = 450_000;

/** The month in Google's time zone (Pacific): "2026-12". */
const MONTH = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' });

const SCRIPT: Record<TargetLanguage, RegExp> = { hi: /\p{Script=Devanagari}/u, gu: /\p{Script=Gujarati}/u };
/** A sentence without one letter of the language's own script. A short line like "OTP" may stay as it is. */
const notTranslated = (english: string, text: string, target: TargetLanguage) => english.split(' ').length > 3 && !SCRIPT[target].test(text);

/** English -> Hindi and Gujarati through the one active provider, within the free amount of a month. */
@Injectable()
export class TranslationService {
  private readonly logger = new Logger('Translation');

  constructor(
    @Inject(TRANSLATION_ADAPTER) readonly adapter: TranslationAdapter | null,
    private readonly database: DatabaseService,
  ) {}

  /** Every text in every target language, in the same order. Throws TranslationError. */
  async fromEnglish(texts: string[], targets: readonly TargetLanguage[]): Promise<Record<TargetLanguage, string[]>> {
    const adapter = this.adapter;
    if (!adapter) throw new TranslationError('TRANSLATE_OFF');
    const html = texts.map(toHtml);
    if (!(await this.reserve(html.join('').length * targets.length))) {
      this.logger.error('SUPER ADMIN ALERT: the free translation amount of this month is used up');
      throw new TranslationError('TRANSLATE_LIMIT');
    }
    try {
      const done = await Promise.all(
        targets.map(async (target) => {
          const out = (await adapter.translate(html, target)).map((t) => toText(t, target));
          if (out.some((t, i) => t === '' || notTranslated(texts[i] ?? '', t, target))) throw new Error('a text came back empty or in English');
          return [target, out] as const;
        }),
      );
      return Object.fromEntries(done) as Record<TargetLanguage, string[]>;
    } catch (error) {
      this.logger.error(`Translation failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw new TranslationError('TRANSLATE_FAILED');
    }
  }

  /** Counts the letters before they are sent; false = they would pass the free amount. */
  private async reserve(letters: number): Promise<boolean> {
    if (letters > FREE_LETTERS) return false;
    const month = MONTH.format(new Date());
    const counted = await this.database.run({ kind: 'system', reason: 'count translated letters' }, (db) =>
      db.$executeRaw`INSERT INTO translation_usage (month, characters) VALUES (${month}, ${letters})
        ON CONFLICT (month) DO UPDATE SET characters = translation_usage.characters + ${letters}
        WHERE translation_usage.characters + ${letters} <= ${FREE_LETTERS}`,
    );
    return counted === 1;
  }
}
