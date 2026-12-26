import type { MetadataRoute } from 'next';

/** Lets the phone install Aangan like an app: own icon, full screen (Common p4, V5-19). Colours are the locked brand ones. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Aangan',
    short_name: 'Aangan',
    description: 'Aangan: homes, plots and shops in Junagadh',
    id: '/',
    start_url: '/start',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#00bcd4',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
