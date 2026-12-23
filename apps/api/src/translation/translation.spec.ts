import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config.js';
import { GoogleTranslateAdapter } from './google-translate.adapter.js';
import { toHtml, toText } from './markup.js';

const adapter = new GoogleTranslateAdapter({ apiKey: 'key', url: 'https://translate.test/v2' });
const answer = (translations: unknown[], status = 200) => new Response(JSON.stringify({ data: { translations } }), { status });

describe('translation of the Terms / Privacy (owner, 23 Dec 2026)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('our name, emails and links are not translated; signs come back as typed', () => {
    expect(toHtml('Aangan & you: a < b')).toBe('<span translate="no">Aangan</span> &amp; you: a &lt; b');
    expect(toHtml('Write to help@example.com or https://example.com/x now')).toBe(
      'Write to <span translate="no">help@example.com</span> or <span translate="no">https://example.com/x</span> now',
    );
    expect(toText('<span translate="no">Aangan</span> और &quot;आप&quot; &amp; हम &lt;1&gt; it&#39;s', 'hi')).toBe('आंगन और "आप" & हम <1> it\'s');
    expect(toText('<span translate="no">Aangan</span> ના', 'gu')).toBe('આંગણ ના');
    expect(toText('<scr<b>ipt>ab</scr<b>ipt> <b', 'hi')).not.toContain('<');
  });

  it('the key goes in a header, never in the address; long texts go in several requests, order kept', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const { q } = JSON.parse(String(init?.body)) as { q: string[] };
      return answer(q.map((t) => ({ translatedText: `${t.slice(0, 5)}!` })));
    });
    const many = Array.from({ length: 150 }, (_, i) => String(i).padStart(5, '0') + 'x'.repeat(300));
    expect(await adapter.translate(many, 'gu')).toEqual(many.map((t) => `${t.slice(0, 5)}!`));
    expect(fetch.mock.calls.length).toBeGreaterThan(1);
    for (const [url, init] of fetch.mock.calls) {
      expect(url).toBe('https://translate.test/v2');
      expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('key');
      expect(String(init?.body).length).toBeLessThan(30_000);
    }
  });

  it('busy = one more try; a refused key is not tried again and says only the reason', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(answer([], 503)).mockResolvedValueOnce(answer([{ translatedText: 'एक' }]));
    expect(await adapter.translate(['One'], 'hi')).toEqual(['एक']);
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'secret', details: [{ reason: 'API_KEY_INVALID' }] } }), { status: 400 }));
    await expect(adapter.translate(['One'], 'hi')).rejects.toThrow('Google Translation answered 400 API_KEY_INVALID');
    expect(fetch).toHaveBeenCalledTimes(3);
    fetch.mockResolvedValueOnce(answer([]));
    await expect(adapter.translate(['One'], 'hi')).rejects.toThrow('unknown answer');
  });

  it('key check: accepted, refused, not reachable', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    fetch.mockResolvedValueOnce(answer([]));
    expect(await adapter.checkKeys()).toBe('ok');
    fetch.mockResolvedValueOnce(answer([], 403));
    expect(await adapter.checkKeys()).toBe('wrong-keys');
    fetch.mockResolvedValueOnce(answer([], 500));
    expect(await adapter.checkKeys()).toBe('unreachable');
    fetch.mockRejectedValueOnce(new Error('down'));
    expect(await adapter.checkKeys()).toBe('unreachable');
  });

  it('settings: no key = off; another address only on a developer machine', () => {
    const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/x' };
    expect(loadConfig(base).translation).toBeNull();
    expect(loadConfig({ ...base, GOOGLE_TRANSLATE_KEY: ' k ' }).translation).toEqual({ apiKey: 'k', url: 'https://translation.googleapis.com/language/translate/v2' });
    expect(loadConfig({ ...base, GOOGLE_TRANSLATE_KEY: 'k', GOOGLE_TRANSLATE_URL: 'http://127.0.0.1:1' }).translation?.url).toBe('http://127.0.0.1:1');
  });
});
