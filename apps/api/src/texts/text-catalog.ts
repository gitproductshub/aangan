import type { TextArea } from '@aangan/validation';
import { type Locale, LOCALES } from '../common/locale.js';
import { EMAIL_TEXTS, type EmailTexts, ONE_SUBJECT } from '../messaging/templates.js';
import { NEWS_TEXTS } from '../news/news-texts.js';
import type { Changed } from './changed.js';

/** One text of ours in its languages; null = there is none in this language (the subject of an email that has all three in it). */
export type InLanguages = Record<Locale, string | null>;
type Words = Record<Locale, Record<string, unknown> | readonly string[]>;

/** Every text of an area by its key: "ACCOUNT.ACTIVE.0" (title), "LOGIN.subject". */
function flat(kinds: Record<string, Words>, has: (kind: string, field: string, locale: Locale) => boolean = () => true): ReadonlyMap<string, InLanguages> {
  const texts = new Map<string, InLanguages>();
  for (const [kind, words] of Object.entries(kinds)) {
    for (const [field, english] of Object.entries(words.en)) {
      // Not a text of its own (the names of the roles), or none at all ("no warning").
      if (typeof english !== 'string' || english === '') continue;
      const of = (locale: Locale) => (has(kind, field, locale) ? (words[locale] as Record<string, string>)[field]! : null);
      texts.set(`${kind}.${field}`, { en: of('en'), hi: of('hi'), gu: of('gu') });
    }
  }
  return texts;
}
/** The texts that stand on the server. Those of the website and the panels (APP) stand in the website itself. */
export const CATALOG: Record<Exclude<TextArea, 'APP'>, ReadonlyMap<string, InLanguages>> = {
  NEWS: flat(NEWS_TEXTS as unknown as Record<string, Words>),
  EMAIL: flat(EMAIL_TEXTS as unknown as Record<string, Words>, (kind, field, locale) => locale === 'en' || field !== 'subject' || !ONE_SUBJECT.includes(kind as keyof EmailTexts)),
};

/** The words of the emails with what is another one now. */
export function emailTexts(changed: Changed): EmailTexts {
  if (LOCALES.every((locale) => Object.keys(changed[locale]).length === 0)) return EMAIL_TEXTS;
  const next = structuredClone(EMAIL_TEXTS) as unknown as Record<string, Record<Locale, Record<string, string>>>;
  for (const locale of LOCALES) {
    for (const [key, text] of Object.entries(changed[locale])) {
      const [kind = '', field = ''] = key.split('.');
      if (CATALOG.EMAIL.has(key)) next[kind]![locale][field] = text;
    }
  }
  return next as unknown as EmailTexts;
}
