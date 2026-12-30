import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppUpdater } from '../components/AppUpdater';
import { ErrorReporting } from '../components/ErrorReporting';
import { InstallBanner } from '../components/InstallBanner';
import { PreferencesProvider } from '../components/PreferencesProvider';
import { ToastProvider } from '../components/Toast';
import '../design/tokens.css';
import '../design/global.css';
import { publicTexts } from '../i18n/messages';
import { getPreferences } from '../lib/preferences.server';
import { readTexts } from '../lib/texts.server';
import { devanagari, gujarati, jakarta } from './fonts';

export const metadata: Metadata = {
  title: 'Aangan',
  applicationName: 'Aangan',
  appleWebApp: { capable: true, title: 'Aangan', statusBarStyle: 'default' },
  icons: { apple: '/icons/icon-192.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FFFFFF' },
    { media: '(prefers-color-scheme: dark)', color: '#0E1114' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const prefs = await getPreferences();
  return (
    <html
      lang={prefs.locale}
      data-theme={prefs.theme}
      data-text={prefs.textSize}
      className={`${jakarta.variable} ${devanagari.variable} ${gujarati.variable}`}
    >
      <body>
        <PreferencesProvider initial={prefs} messages={publicTexts(await readTexts(prefs.locale))}>
          <ToastProvider>
            <ErrorReporting />
            <AppUpdater />
            <InstallBanner />
            {children}
          </ToastProvider>
        </PreferencesProvider>
      </body>
    </html>
  );
}
