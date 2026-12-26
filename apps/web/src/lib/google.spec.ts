import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as robots } from '../app/robots.txt/route';
import { GET as sitemap } from '../app/sitemap.xml/route';

vi.mock('next/headers', () => ({ cookies: async () => new Map(), headers: async () => new Headers({ 'x-forwarded-host': 'aangan.example', 'x-forwarded-proto': 'https' }) }));

describe('what Google reads (Phase 4.6)', () => {
  beforeEach(() => vi.stubGlobal('fetch', async () => new Response(JSON.stringify([{ id: 'b1', at: '2026-12-20T10:00:00.000Z', of: 'projects' }, { id: 'p1', at: '2026-12-20T10:00:00.000Z', of: 'property' }]))));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('the test link: pages may be read (WhatsApp needs them), no sitemap', async () => {
    const text = await (await robots()).text();
    expect(text).toContain('Allow: /\nDisallow: /app\n');
    expect(text).not.toContain('Sitemap');
    expect((await sitemap()).status).toBe(404);
  });

  it('live: the sitemap with the pages and every open property and project', async () => {
    vi.stubEnv('SITE_INDEX', 'on');
    expect(await (await robots()).text()).toContain('Sitemap: https://aangan.example/sitemap.xml');
    const xml = await (await sitemap()).text();
    expect(xml).toContain('<loc>https://aangan.example/properties</loc>');
    expect(xml).toContain('<url><loc>https://aangan.example/property/p1</loc><lastmod>2026-12-20T10:00:00.000Z</lastmod></url>');
    expect(xml).toContain('<url><loc>https://aangan.example/projects/b1</loc>');
    // The API asleep: the pages alone.
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('asleep')));
    expect(await (await sitemap()).text()).not.toContain('/property/');
  });
});
