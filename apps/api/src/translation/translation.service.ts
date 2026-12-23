import { Inject, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { toHtml, toText } from './markup.js';
import { type TargetLanguage, type TranslationAdapter, TranslationError } from './translation.types.js';

export const TRANSLATION_ADAPTER = Symbol('TRANSLATION_ADAPTER');

/** Google gives 500,000 letters a month free. We stop before it, so it never costs money (CLAUDE.md section 14). */
export const FREE_LETTERS = 450_000;

/** The month of Google's bill (Pacific time): "2026-12". */
const MONTH = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' });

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
          if (out.some((t) => t === '')) throw new Error('a translated text is empty');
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
