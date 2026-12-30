import { BRAND_COLOR } from '@aangan/validation';
import type { MetadataRoute } from 'next';
import { brandFile, OUR_NAME } from '../lib/brand';
import { readBrand } from '../lib/texts.server';

/** Lets the phone install Aangan like an app: own icon, full screen (Common p4, V5-19). Name, colour and icon are those of the branding (Phase 10.12). */
export const dynamic = 'force-dynamic';

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { name, tagline, color, icon, version } = await readBrand();
  const title = name?.en ?? OUR_NAME;
  const picture = (file: 'icon-192' | 'icon-512' | 'maskable-512') => (icon ? brandFile(file, version) : `/icons/${file}.png`);
  return {
    name: title,
    short_name: title,
    description: tagline?.en ?? `${title}: homes, plots and shops in Junagadh`,
    id: '/',
    start_url: '/start',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: color ?? BRAND_COLOR,
    icons: [
      { src: picture('icon-192'), sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: picture('icon-512'), sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: picture('maskable-512'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
