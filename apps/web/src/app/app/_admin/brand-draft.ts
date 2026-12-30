import { type Brand, BRAND_COLOR, type BrandPicture, type InThree, SOCIALS, withBrandName } from '@aangan/validation';
import type { Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { fill } from '../../../i18n/config';
import { SOCIAL_NAME } from '../../../lib/brand';
import type { ResetLine } from './ResetToDefault';

type PictureLinks = Record<BrandPicture, string | null>;
/** A branding with links to its pictures: the one of now, an older one, or the one of the preview. */
export interface BrandView {
  brand: Brand;
  pictures: PictureLinks;
}
export type BrandPart = keyof Brand;
/** What stands on the website where the branding says nothing, with our own name in it. */
export type StandardWords = Record<'footer' | 'title' | 'about', InThree>;

export const OUR_NAMES: InThree = { en: 'Aangan', hi: 'आंगन', gu: 'આંગણ' };
export const NO_BRAND: BrandView = {
  brand: { name: null, tagline: null, logo: null, logoDark: null, icon: null, favicon: null, color: null, footer: null, email: null, social: Object.fromEntries(SOCIALS.map((kind) => [kind, null])) as Brand['social'], title: null, about: null },
  pictures: { logo: null, logoDark: null, icon: null, favicon: null },
};
/** The lines of the page, by their place. */
export const PARTS: Record<'name' | 'look' | 'reach', readonly BrandPart[]> = {
  name: ['name', 'tagline', 'footer', 'email'],
  look: ['logo', 'logoDark', 'icon', 'favicon', 'color'],
  reach: ['title', 'about', 'social'],
};
const ORDER: readonly BrandPart[] = Object.values(PARTS).flat();
export const isPicture = (part: BrandPart): part is BrandPicture => part === 'logo' || part === 'logoDark' || part === 'icon' || part === 'favicon';

const same = (a: unknown, b: unknown): boolean => (a && b && typeof a === 'object' && typeof b === 'object' ? Object.keys(a).every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) : a === b);
/** The parts that are another one than in the other branding. */
export const changedParts = (now: Brand, other: Brand): BrandPart[] => ORDER.filter((part) => !same(now[part], other[part]));

/** Words of a part as a visitor reads them; null = the branding has none and Aangan has none of its own. */
export function wordsOf(brand: Brand, part: 'name' | 'tagline' | 'footer' | 'title' | 'about', standard: StandardWords, locale: Locale): string | null {
  if (part === 'name') return (brand.name ?? OUR_NAMES)[locale];
  if (part === 'tagline') return brand.tagline?.[locale] ?? null;
  return brand[part]?.[locale] ?? withBrandName(standard[part][locale], brand.name);
}

/** One part in a few words, for the lines and for "this goes back to that". */
export function partText(m: Messages, brand: Brand, part: BrandPart, standard: StandardWords, locale: Locale): string {
  const t = m.branding;
  switch (part) {
    case 'logo':
    case 'logoDark':
    case 'icon':
    case 'favicon':
      return brand[part] ? t.mine : part === 'favicon' ? t.same : part === 'logoDark' ? t.none : t.house;
    case 'color':
      return brand.color ?? BRAND_COLOR;
    case 'email':
      return brand.email ?? t.none;
    case 'social': {
      const mine = SOCIALS.filter((kind) => brand.social[kind]);
      return mine.length ? mine.map((kind) => SOCIAL_NAME[kind]).join(', ') : t.none;
    }
    default:
      return wordsOf(brand, part, standard, locale) ?? t.none;
  }
}

export const linesTo = (m: Messages, from: Brand, to: Brand, standard: StandardWords, locale: Locale): ResetLine[] => changedParts(from, to).map((part) => ({ label: m.branding.parts[part], now: partText(m, from, part, standard, locale), standard: partText(m, to, part, standard, locale) }));
export const waitingText = (m: Messages, n: number): string => fill(m.branding.waiting, { n });
