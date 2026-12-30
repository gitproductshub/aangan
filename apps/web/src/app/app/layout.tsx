import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { WithTexts } from '../../components/PreferencesProvider';
import { getPreferences } from '../../lib/preferences.server';
import { readTexts } from '../../lib/texts.server';
import { AppGate } from './AppGate';

export const metadata: Metadata = {
  title: 'Aangan',
  robots: { index: false, follow: false },
};

// Everything after login: the panel of the member's role, or the screen of the account state (Phase 1.8).
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { locale } = await getPreferences();
  return (
    <WithTexts messages={await readTexts(locale)}>
      <AppGate>{children}</AppGate>
    </WithTexts>
  );
}
