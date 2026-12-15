import { Noto_Sans_Devanagari, Noto_Sans_Gujarati, Plus_Jakarta_Sans } from 'next/font/google';

// Locked fonts (CLAUDE.md section 3). next/font downloads them at build time and serves them from our own site:
// no request to Google from the user's phone (faster, and no third-party tracking).
export const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-jakarta',
});

export const devanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: ['400', '600', '700'],
  display: 'swap',
  variable: '--font-deva',
  preload: false,
});

export const gujarati = Noto_Sans_Gujarati({
  subsets: ['gujarati'],
  weight: ['400', '600', '700'],
  display: 'swap',
  variable: '--font-guj',
  preload: false,
});
