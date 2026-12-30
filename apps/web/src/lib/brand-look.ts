import { BRAND_COLOR, brandColors, SOCIALS, type Social } from '@aangan/validation';
import type { Locale } from '../i18n/config';
import { brandFile, OUR_NAME, type ShownBrand, type SiteBrand } from './brand';

// Only for the server: the colours are worked out there, so a visitor does not load how (the speed budget of the website).
export const OWN_SITE_BRAND: SiteBrand = { version: null, name: null, tagline: null, color: null, footer: null, email: null, social: Object.fromEntries(SOCIALS.map((kind) => [kind, null])) as SiteBrand['social'], title: null, about: null, logo: false, logoDark: false, icon: false, favicon: false };

export function shownBrand(brand: SiteBrand, locale: Locale): ShownBrand {
  return {
    name: brand.name?.[locale] ?? OUR_NAME,
    latin: brand.name?.en ?? OUR_NAME,
    logo: brand.logo ? brandFile('logo', brand.version) : null,
    logoDark: brand.logoDark ? brandFile('logo-dark', brand.version) : null,
    tagline: brand.tagline?.[locale] ?? null,
    email: brand.email,
    social: SOCIALS.flatMap((kind) => (brand.social[kind] ? [[kind, brand.social[kind]] as [Social, string]] : [])),
  };
}

/** Name and colours for the page without internet: it is a file on the phone and asks nobody (public/offline.js). null = our own. */
export function offlineLook({ name, color }: SiteBrand): string | null {
  if (!name && !color) return null;
  const of = (c: Record<string, string>) => ({ brand: c.brand, on: c.onBrand, soft: c.soft, teal: c.primary });
  const colors = color && color !== BRAND_COLOR ? brandColors(color) : null;
  return JSON.stringify({ name: name?.en ?? OUR_NAME, ...(colors && { light: of(colors.light), dark: of(colors.dark) }) });
}

const sheet = (colors: Record<string, string>) => Object.entries(colors).map(([name, value]) => `--${name}:${value}`).join(';');
/** Its colours in the place of ours, for the whole website and every panel; null = our own. Read after design/tokens.css, so the same names win. */
export function brandCss(color: string | null): string | null {
  if (!color || color === BRAND_COLOR) return null;
  const { light, dark } = brandColors(color);
  return `:root,[data-theme='light']{${sheet(light)}}[data-theme='dark']{${sheet(dark)}}@media (prefers-color-scheme:dark){[data-theme='auto']{${sheet(dark)}}}`;
}
