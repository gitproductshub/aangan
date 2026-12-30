import { listed, siteOrigin } from '../../lib/site.server';

export const dynamic = 'force-dynamic';

/**
 * What Google and others may read (Phase 4.6). The website is open to them, also on the test link: there every page says "noindex" (proxy.ts), and
 * WhatsApp needs the page for the preview of a link. The panels and the login are nobody's search result.
 */
export async function GET(): Promise<Response> {
  const lines = ['User-agent: *', 'Allow: /', 'Disallow: /app', 'Disallow: /start', 'Disallow: /login', 'Disallow: /register', 'Disallow: /lock', 'Disallow: /stopped', 'Disallow: /invite'];
  if (listed()) lines.push('', `Sitemap: ${await siteOrigin()}/sitemap.xml`);
  return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
