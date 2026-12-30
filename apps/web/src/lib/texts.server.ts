import { renamed } from '@aangan/validation';
import type { Metadata } from 'next';
import { cache } from 'react';
import type { Locale } from '../i18n/config';
import { MESSAGES, type Messages } from '../i18n/messages';
import { brandFile, OUR_NAME, type SiteBrand } from './brand';
import { OWN_SITE_BRAND } from './brand-look';
import { type Changed, NO_CHANGE, withChanges } from './changed-texts';

/** Every page needs the words, so it never waits long for them; without an answer Aangan's own ones stand there. */
const WAIT_MS = 1500;
/** A change is on the website after so long, for everybody. */
const FRESH_MS = 15_000;

/** null = no answer. */
async function ask<T>(what: 'texts' | 'brand'): Promise<T | null> {
  const origin = (process.env.API_ORIGIN ?? 'http://localhost:4000').replace(/\/+$/, '');
  try {
    const res = await fetch(`${origin}/api/v1/site/${what}`, { cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}
interface Known {
  texts: Changed;
  brand: SiteBrand;
  /** The whole language files with both in them: made once, not for every visitor. */
  ready: Map<Locale, Messages>;
}
const OURS: Known = { texts: NO_CHANGE, brand: OWN_SITE_BRAND, ready: new Map() };
let kept: { at: number; known: Promise<Known> } | null = null;
/** Asked once in a while for all visitors together; while the server does not answer, what was known stays. */
function known(): Promise<Known> {
  if (!kept || Date.now() - kept.at > FRESH_MS) {
    const before = kept?.known ?? Promise.resolve(OURS);
    kept = {
      at: Date.now(),
      known: Promise.all([ask<Changed>('texts'), ask<SiteBrand>('brand'), before]).then(([texts, brand, old]) => ({ texts: texts ?? old.texts, brand: brand ?? old.brand, ready: new Map() })),
    };
  }
  return kept.known;
}
/** What is changed at this moment, for Super Admin's own pages. */
export const changedNow = async (): Promise<Changed> => (await ask<Changed>('texts')) ?? NO_CHANGE;

/** The branding of now (Phase 10.12). */
export const readBrand = cache(async (): Promise<SiteBrand> => (await known()).brand);

/** Our own language files with the name of now, for the pages where Super Admin writes other words. */
export const ourTexts = async (): Promise<Record<Locale, Messages>> => renamed(MESSAGES, (await readBrand()).name);

function make(locale: Locale, { texts, brand }: Known): Messages {
  const words = renamed(withChanges(MESSAGES[locale], texts[locale]), brand.name);
  if (!brand.footer && !brand.title && !brand.about) return words;
  const [title = '', about = ''] = words.site.google.home;
  return { ...words, site: { ...words.site, footerLine: brand.footer?.[locale] ?? words.site.footerLine, google: { ...words.site.google, home: [brand.title?.[locale] ?? title, brand.about?.[locale] ?? about] } } };
}
/** The words of a language with what Super Admin wrote instead (Phase 10.11), and the name of now (Phase 10.12). */
export const readTexts = cache(async (locale: Locale): Promise<Messages> => {
  const now = await known();
  const texts = now.ready.get(locale) ?? make(locale, now);
  now.ready.set(locale, texts);
  return texts;
});

/** What stands in the tab of a page, with the name of now. */
export const tab = (title: string, rest: Metadata = {}) => async (): Promise<Metadata> => ({ title: renamed(title, (await readBrand()).name), ...rest });
/** The name after the title of a page, and the picture of a link without a photo of its own. */
export async function siteLook(): Promise<{ siteName: string; picture: string }> {
  const { name, icon, version } = await readBrand();
  return { siteName: name?.en ?? OUR_NAME, picture: icon ? brandFile('icon-512', version) : '/icons/icon-512.png' };
}
