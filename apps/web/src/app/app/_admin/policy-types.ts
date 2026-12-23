import { POLICY_DOCS, POLICY_LOCALES, type PolicyDoc, type PolicyLocale, type PolicySection, policySideReady, type PolicyTexts, samePolicySection } from '@aangan/validation';
import { LOCALE_NAMES } from '../../../i18n/config';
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

/** Names of the languages of a section that are still empty. */
export const emptyLanguages = (s: PolicySection) => POLICY_LOCALES.filter((l) => !policySideReady(s[l])).map((l) => LOCALE_NAMES[l].label);

/** Not word for word in the live text: new or changed. */
export const isChanged = (s: PolicySection, live: PolicySection[]) => !live.some((old) => samePolicySection(old, s));

/** Every empty language of the whole draft, with its place. */
export function missingIn(texts: PolicyTexts): { doc: PolicyDoc; index: number; languages: string[] }[] {
  return POLICY_DOCS.flatMap((doc) => texts[doc].map((s, index) => ({ doc, index, languages: emptyLanguages(s) }))).filter((x) => x.languages.length > 0);
}
