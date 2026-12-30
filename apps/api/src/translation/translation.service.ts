import { BrandService } from '../brand/brand.service.js';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { renamed } from '@aangan/validation';
import { alertSuperAdmin } from '../monitoring/alerts.js';
import { DatabaseService } from '../database/database.service.js';
import { ProviderSetting, type SuperAdminChange } from '../settings/provider-setting.js';
import { toHtml, toText } from './markup.js';
import { type TargetLanguage, TRANSLATION_PROVIDERS, type TranslationAdapter, TranslationError, type TranslationProviderId } from './translation.types.js';

export const TRANSLATION_ADAPTERS = Symbol('TRANSLATION_ADAPTERS');
export const DEFAULT_TRANSLATION: TranslationProviderId = 'gemini';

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

  private readonly setting: ProviderSetting<TranslationProviderId>;

  constructor(
    @Inject(TRANSLATION_ADAPTERS) private readonly adapters: TranslationAdapter[],
    private readonly database: DatabaseService,
    private readonly brand: BrandService,
  ) {
    this.setting = new ProviderSetting(database, 'translation.provider', TRANSLATION_PROVIDERS, { action: 'translation.provider.change', keysMissing: 'COMPANY_NO_KEY' });
  }

  /** The companies Super Admin can pick now: "off" always, the others only with their keys (owner yes, 23/12/2026). */
  available(): TranslationProviderId[] {
    return TRANSLATION_PROVIDERS.filter((p) => p === 'off' || this.adapter(p));
  }

  /** What is in force: his choice while its key is there, else nothing is translated. */
  async provider(): Promise<TranslationProviderId> {
    const chosen = (await this.setting.read()) ?? DEFAULT_TRANSLATION;
    return this.available().includes(chosen) ? chosen : 'off';
  }

  adapter(id: string): TranslationAdapter | undefined {
    return this.adapters.find((a) => a.id === id);
  }

  /** The company that translates now, for the hourly check. */
  async active(): Promise<TranslationAdapter | undefined> {
    return this.adapter(await this.provider());
  }

  async changeProvider(by: SuperAdminChange, next: TranslationProviderId): Promise<void> {
    await this.setting.change(by, next, this.available(), await this.provider());
  }

  /** Every text in every target language, in the same order. Throws TranslationError. */
  async fromEnglish(texts: string[], targets: readonly TargetLanguage[]): Promise<Record<TargetLanguage, string[]>> {
    const adapter = await this.active();
    if (!adapter) throw new TranslationError('TRANSLATE_OFF');
    // A name of its own (Phase 10.12) is kept out of the translation like ours, and comes back in the letters of each language.
    const { name } = (await this.brand.current()).brand;
    const english = name ? texts.map((t) => t.replaceAll(name.en, 'Aangan')) : texts;
    const html = english.map(toHtml);
    if (!(await this.reserve(html.join('').length * targets.length))) {
      alertSuperAdmin(this.logger, 'the free translation amount of this month is used up', { kind: 'COMPANY', company: 'translation_used_up' });
      throw new TranslationError('TRANSLATE_LIMIT');
    }
    try {
      const done = await Promise.all(
        targets.map(async (target) => {
          const out = (await adapter.translate(html, target)).map((t) => toText(t, target));
          if (out.some((t, i) => t === '' || notTranslated(english[i] ?? '', t, target))) throw new Error('a text came back empty or in English');
          return [target, renamed(out, name)] as const;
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
