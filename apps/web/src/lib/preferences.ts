import { DEFAULT_LOCALE, isLocale, type Locale } from '../i18n/config';

// Screen preferences (Common p4): language, theme (Light default, Dark, Auto) and text size.
// Kept in cookies so the server draws the page in the right language and theme from the first byte
// (no flash). After login they are also saved to the member's profile (Phase 1.9).
const THEMES = ['light', 'dark', 'auto'] as const;
export type Theme = (typeof THEMES)[number];
const TEXT_SIZES = ['normal', 'large', 'xlarge'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export const COOKIE = { lang: 'aangan_lang', theme: 'aangan_theme', text: 'aangan_text' } as const;
const ONE_YEAR = 60 * 60 * 24 * 365;

export interface Preferences {
  locale: Locale;
  theme: Theme;
  textSize: TextSize;
}

function pick<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
  return typeof value === 'string' && (list as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Reads preferences from cookie values; anything unknown falls back to the default. */
export function readPreferences(get: (name: string) => string | undefined): Preferences {
  const lang = get(COOKIE.lang);
  return {
    locale: isLocale(lang) ? lang : DEFAULT_LOCALE,
    theme: pick(THEMES, get(COOKIE.theme), 'light'),
    textSize: pick(TEXT_SIZES, get(COOKIE.text), 'normal'),
  };
}

/** Saves one preference in the browser (not secret, so readable by the page; SameSite=Lax). */
export function savePreference(name: (typeof COOKIE)[keyof typeof COOKIE], value: string): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${secure}`;
}
