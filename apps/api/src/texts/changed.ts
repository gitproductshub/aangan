import type { Locale } from '../common/locale.js';

/** The words that are other ones now, by their key. */
export type Changed = Record<Locale, Record<string, string>>;
export const NO_CHANGE: Changed = { en: {}, hi: {}, gu: {} };
