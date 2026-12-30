import type { InThree, Social } from '@aangan/validation';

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

/** Signs of the companies in the line and strength of our other icons. */
export const SOCIAL_ICON: Record<Social, string> = {
  facebook: 'M7 10v4h3v7h4v-7h3l1-4h-4V8a1 1 0 0 1 1-1h3V3h-3a5 5 0 0 0-5 5v2H7',
  instagram: 'M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8M9 12a3 3 0 1 0 6 0a3 3 0 0 0-6 0M16.5 7.5v.01',
  youtube: 'M3 8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V8M10 9l5 3l-5 3V9',
  x: 'M4 4l11.7 16H20L8.3 4H4M4 20l6.8-6.8M13.2 10.8L20 4',
  linkedin: 'M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8M8 11v5M8 8v.01M12 16v-5M16 16v-3a2 2 0 0 0-4 0',
};
export const SOCIAL_NAME: Record<Social, string> = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', x: 'X', linkedin: 'LinkedIn' };
