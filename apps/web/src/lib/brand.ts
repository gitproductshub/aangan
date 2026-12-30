import { BRAND_COLOR, brandColors, type InThree, SOCIALS, type Social } from '@aangan/validation';
import type { Locale } from '../i18n/config';

/** The branding of now as the server gives it to everybody (`apps/api/src/brand/brand.service.ts`). */
export interface SiteBrand {
  /** null = Aangan as it came. */
  version: string | null;
  name: InThree | null;
  tagline: InThree | null;
  color: string | null;
  footer: InThree | null;
  email: string | null;
  social: Record<Social, string | null>;
  title: InThree | null;
  about: InThree | null;
  logo: boolean;
  logoDark: boolean;
  icon: boolean;
  favicon: boolean;
}
export const OWN_SITE_BRAND: SiteBrand = { version: null, name: null, tagline: null, color: null, footer: null, email: null, social: Object.fromEntries(SOCIALS.map((kind) => [kind, null])) as SiteBrand['social'], title: null, about: null, logo: false, logoDark: false, icon: false, favicon: false };

/** What a page needs of it, in the language of the visitor. */
export interface ShownBrand {
  name: string;
  /** In Latin letters, for a file and its name. */
  latin: string;
  /** Addresses of the pictures; null = the house and the name. */
  logo: string | null;
  logoDark: string | null;
  tagline: string | null;
  email: string | null;
  social: [Social, string][];
}
export const OUR_NAME = 'Aangan';
/** Our own sign, as long as there is no logo. */
export const HOUSE_ICON = 'M5 12l-2 0l9-9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6';
export const OWN_LOOK: ShownBrand = { name: OUR_NAME, latin: OUR_NAME, logo: null, logoDark: null, tagline: null, email: null, social: [] };

export const brandFile = (name: 'logo' | 'logo-dark' | 'favicon' | 'icon-180' | 'icon-192' | 'icon-512' | 'maskable-512', version: string | null) => `/api/v1/site/brand/${name}?v=${version ?? ''}`;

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

/** Signs of the companies in the line and strength of our other icons. */
export const SOCIAL_ICON: Record<Social, string> = {
  facebook: 'M7 10v4h3v7h4v-7h3l1-4h-4V8a1 1 0 0 1 1-1h3V3h-3a5 5 0 0 0-5 5v2H7',
  instagram: 'M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8M9 12a3 3 0 1 0 6 0a3 3 0 0 0-6 0M16.5 7.5v.01',
  youtube: 'M3 8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V8M10 9l5 3l-5 3V9',
  x: 'M4 4l11.7 16H20L8.3 4H4M4 20l6.8-6.8M13.2 10.8L20 4',
  linkedin: 'M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8M8 11v5M8 8v.01M12 16v-5M16 16v-3a2 2 0 0 0-4 0',
};
export const SOCIAL_NAME: Record<Social, string> = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', x: 'X', linkedin: 'LinkedIn' };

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
