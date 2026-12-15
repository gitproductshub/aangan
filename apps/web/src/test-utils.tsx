import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { PreferencesProvider } from './components/PreferencesProvider';
import { ToastProvider } from './components/Toast';
import { MESSAGES } from './i18n/messages';
import type { Preferences } from './lib/preferences';

export const refresh = vi.fn();
export const replace = vi.fn();
// Same object every render, like the real Next.js router.
const router = { refresh, replace };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

/** Renders a component the way the app does: with language / theme preferences and toasts. */
export function renderWithPrefs(ui: ReactElement, prefs: Partial<Preferences> = {}) {
  const initial: Preferences = { locale: 'en', theme: 'light', textSize: 'normal', ...prefs };
  return render(
    <PreferencesProvider initial={initial} messages={MESSAGES[initial.locale]}>
      <ToastProvider>{ui}</ToastProvider>
    </PreferencesProvider>,
  );
}
