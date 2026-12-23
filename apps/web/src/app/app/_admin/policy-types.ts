import { POLICY_DOCS, POLICY_LOCALES, type PolicyDoc, type PolicyLocale, type PolicySection, policySideEmpty, policySideReady, type PolicyTexts, samePolicySection } from '@aangan/validation';
import type { Messages } from '../../../i18n/messages';

export interface PolicyVersion {
  number: number;
  /** "2026-12-23". */
  publishedOn: string;
}
export interface PolicyDraft {
  rev: number;
  texts: PolicyTexts;
}
export interface PolicyEditorView {
  live: PolicyVersion & { texts: PolicyTexts };
  draft: PolicyDraft | null;
}
export interface PolicyVersionRow extends PolicyVersion {
  id: string;
  publishedBy: string | null;
}

export const docTitle = (m: Messages, doc: PolicyDoc) => (doc === 'terms' ? m.login.termsTitle : m.login.privTitle);

/** The heading in the page language, or in the first language that has one. */
export function headingOf(section: PolicySection, locale: PolicyLocale): string {
  return section[locale].heading || POLICY_LOCALES.map((l) => section[l].heading).find((h) => h !== '') || '';
}

/** Places still to fill, as written in the text: "[ADDRESS]", "[__ days]". */
export function blanksIn(...texts: string[]): string[] {
  return [...new Set(texts.join('\n').match(/\[[^[\]\n]{1,60}\]/g) ?? [])];
}
export const sectionBlanks = (s: PolicySection) => POLICY_LOCALES.flatMap((l) => blanksIn(s[l].heading, ...s[l].points));

/**
 * What a section still needs: its English; or a whole language, which can be translated; or the rest of a language that
 * Super Admin began to write himself (never translated over it).
 */
export function needs(s: PolicySection): 'english' | 'translation' | 'rest' | null {
  if (!policySideReady(s.en)) return 'english';
  if (POLICY_LOCALES.some((l) => policySideEmpty(s[l]))) return 'translation';
  return POLICY_LOCALES.every((l) => policySideReady(s[l])) ? null : 'rest';
}
export const hasUntranslated = (texts: PolicyTexts) => POLICY_DOCS.some((doc) => texts[doc].some((s) => needs(s) === 'translation'));

/** Not word for word in the live text: new or changed. */
export const isChanged = (s: PolicySection, live: PolicySection[]) => !live.some((old) => samePolicySection(old, s));

/** Every section of the draft that only Super Admin can finish, with its place. */
export const unfinished = (texts: PolicyTexts): { doc: PolicyDoc; index: number; need: 'english' | 'rest' }[] =>
  POLICY_DOCS.flatMap((doc) =>
    texts[doc].flatMap((s, index) => {
      const need = needs(s);
      return need === 'english' || need === 'rest' ? { doc, index, need } : [];
    }),
  );
