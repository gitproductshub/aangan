import { featureOfPage, SITE_FEATURES } from '@aangan/validation';
import { listed, readOff, readPages, siteOrigin } from '../../lib/site.server';

export const dynamic = 'force-dynamic';

const PAGES = ['/', '/properties', '/projects', '/events', '/home-setup', '/explore', '/about', '/terms', '/privacy'];

/** All open pages of the website for Google (Phase 4.6); only on the live website. */
export async function GET(): Promise<Response> {
  if (!listed()) return new Response(null, { status: 404 });
  const origin = await siteOrigin();
  const off = await readOff();
  const open = PAGES.filter((path) => {
    const key = featureOfPage(path, SITE_FEATURES);
    return !key || !off[key];
  });
  const urls = [...open.map((path) => `<url><loc>${origin}${path}</loc></url>`), ...(await readPages()).map(({ id, at, of }) => `<url><loc>${origin}/${of}/${id}</loc><lastmod>${at}</lastmod></url>`)];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
