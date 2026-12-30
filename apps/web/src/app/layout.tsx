import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppUpdater } from '../components/AppUpdater';
import { ErrorReporting } from '../components/ErrorReporting';
import { InstallBanner } from '../components/InstallBanner';
import { KeptLook } from '../components/KeptLook';
import { PreferencesProvider } from '../components/PreferencesProvider';
import { ToastProvider } from '../components/Toast';
import '../design/tokens.css';
import '../design/global.css';
import { brandFile, OUR_NAME } from '../lib/brand';
import { brandCss, offlineLook, shownBrand } from '../lib/brand-look';
import { publicTexts } from '../i18n/messages';
import { getPreferences } from '../lib/preferences.server';
import { readBrand, readTexts } from '../lib/texts.server';
import { devanagari, gujarati, jakarta } from './fonts';

export async function generateMetadata(): Promise<Metadata> {
  const { name, icon, favicon, version } = await readBrand();
  const title = name?.en ?? OUR_NAME;
  return {
    title,
    applicationName: title,
    appleWebApp: { capable: true, title, statusBarStyle: 'default' },
    icons: {
      icon: favicon ? { url: brandFile('favicon', version), type: 'image/png', sizes: '48x48' } : [{ url: '/favicon.ico', sizes: '32x32' }, { url: '/icon.svg', type: 'image/svg+xml', sizes: 'any' }],
      apple: icon ? brandFile('icon-180', version) : '/icons/icon-192.png',
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FFFFFF' },
    { media: '(prefers-color-scheme: dark)', color: '#0E1114' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [prefs, brand] = [await getPreferences(), await readBrand()];
  const css = brandCss(brand.color);
  return (
    <html
      lang={prefs.locale}
      data-theme={prefs.theme}
      data-text={prefs.textSize}
      className={`${jakarta.variable} ${devanagari.variable} ${gujarati.variable}`}
    >
      <body>
        {css ? <style>{css}</style> : null}
        <PreferencesProvider brand={shownBrand(brand, prefs.locale)} initial={prefs} messages={publicTexts(await readTexts(prefs.locale))}>
          <ToastProvider>
            <ErrorReporting />
            <AppUpdater />
            <KeptLook look={offlineLook(brand)} />
            <InstallBanner />
            {children}
          </ToastProvider>
        </PreferencesProvider>
      </body>
    </html>
  );
}
