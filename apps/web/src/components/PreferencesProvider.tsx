'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useTransition, type ReactNode } from 'react';
import type { Locale } from '../i18n/config';
import type { Messages } from '../i18n/messages';
import { OWN_LOOK, type ShownBrand } from '../lib/brand';
import { COOKIE, savePreference, type Preferences, type TextSize, type Theme } from '../lib/preferences';

interface PreferencesValue extends Omit<Preferences, 'lite'> {
  messages: Messages;
  /** Name, logo and links of now (Phase 10.12). */
  brand: ShownBrand;
  /** The theme really shown now: 'auto' is resolved from the phone / computer setting. */
  shownTheme: 'light' | 'dark';
  switching: boolean;
  /** Less data: chosen here, or "Data saver" of the phone. */
  lite: boolean;
  setLocale: (locale: Locale) => void;
  setTheme: (theme: Theme) => void;
  setTextSize: (size: TextSize) => void;
  setLite: (on: boolean) => void;
}

const Ctx = createContext<PreferencesValue | null>(null);

function useSystemDark(): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setDark(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return dark;
}

export function PreferencesProvider({
  initial,
  messages,
  brand = OWN_LOOK,
  children,
}: {
  initial: Preferences;
  messages: Messages;
  brand?: ShownBrand;
  children: ReactNode;
}) {
  const router = useRouter();
  const [switching, startTransition] = useTransition();
  const [theme, setThemeState] = useState<Theme>(initial.theme);
  const [textSize, setTextSizeState] = useState<TextSize>(initial.textSize);
  const [locale, setLocaleState] = useState<Locale>(initial.locale);
  const [chosen, setChosen] = useState<boolean | null>(initial.lite);
  const [saver, setSaver] = useState(false);
  useEffect(() => setSaver((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true), []);
  const lite = chosen ?? saver;
  const systemDark = useSystemDark();

  // Language: save, then the server draws the whole page again in the new language (menus, forms, messages).
  const setLocale = useCallback(
    (next: Locale) => {
      savePreference(COOKIE.lang, next);
      document.documentElement.lang = next;
      setLocaleState(next);
      startTransition(() => router.refresh());
    },
    [router],
  );

  const setTheme = useCallback((next: Theme) => {
    savePreference(COOKIE.theme, next);
    document.documentElement.dataset.theme = next;
    setThemeState(next);
  }, []);

  const setTextSize = useCallback((next: TextSize) => {
    savePreference(COOKIE.text, next);
    document.documentElement.dataset.text = next;
    setTextSizeState(next);
  }, []);

  const setLite = useCallback((on: boolean) => {
    savePreference(COOKIE.lite, on ? '1' : '0');
    setChosen(on);
  }, []);

  const value = useMemo<PreferencesValue>(
    () => ({
      locale,
      theme,
      textSize,
      messages,
      brand,
      shownTheme: theme === 'auto' ? (systemDark ? 'dark' : 'light') : theme,
      switching,
      lite,
      setLocale,
      setTheme,
      setTextSize,
      setLite,
    }),
    [locale, theme, textSize, messages, brand, systemDark, switching, lite, setLocale, setTheme, setTextSize, setLite],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Inside it stand other texts: all of them, in the panels (Phase 4.6). */
export function WithTexts({ messages, children }: { messages: Messages; children: ReactNode }) {
  const outside = usePreferences();
  const value = useMemo(() => ({ ...outside, messages }), [outside, messages]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePreferences(): PreferencesValue {
  const value = useContext(Ctx);
  if (!value) throw new Error('usePreferences must be used inside <PreferencesProvider>');
  return value;
}

/** Texts of the current language. */
export function useMessages(): Messages {
  return usePreferences().messages;
}
