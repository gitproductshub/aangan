// Languages of the product (Common p4): English is the default, then Hindi and Gujarati.
export const LOCALES = ['en', 'hi', 'gu'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

// Names as in the locked UI (langList in Panel-UI-LOCKED.dc.html): [menu label, short label on the header button].
export const LOCALE_NAMES: Record<Locale, { label: string; short: string }> = {
  en: { label: 'English', short: 'EN' },
  hi: { label: 'हिंदी', short: 'हि' },
  gu: { label: 'ગુજરાતી', short: 'ગુ' },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Puts values into a text: fill('Page {a} of {b}', { a: 1, b: 3 }) -> 'Page 1 of 3'. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}
