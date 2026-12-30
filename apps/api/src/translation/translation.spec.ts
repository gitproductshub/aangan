import { type BrandService, OWN_BRAND } from '../brand/brand.service.js';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config.js';
import { AzureAdapter } from './azure.adapter.js';
import { GeminiAdapter } from './gemini.adapter.js';
import type { DatabaseService } from '../database/database.service.js';
import { toHtml, toText } from './markup.js';
import { TranslationService } from './translation.service.js';

const URL_BASE = 'https://gemini.test/v1beta';
const models = (...names: string[]) => new Response(JSON.stringify({ models: names.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) }));
const answer = (texts: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: JSON.stringify(texts) }] } }] }));
const refusal = (status: number, reason: string) => new Response(JSON.stringify({ error: { message: 'secret', details: [{ reason }] } }), { status });

describe('translation of the Terms / Privacy (owner, 23 Dec 2026)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('our name, emails and links are not translated; signs come back as typed', () => {
    expect(toHtml('Ticket {n} waits')).toBe('Ticket <span translate="no">{n}</span> waits');
    expect(toHtml('Aangan & you: a < b')).toBe('<span translate="no">Aangan</span> &amp; you: a &lt; b');
    expect(toHtml('Write to help@example.com or https://example.com/x now')).toBe(
      'Write to <span translate="no">help@example.com</span> or <span translate="no">https://example.com/x</span> now',
    );
    expect(toText('<span translate="no">Aangan</span> और &quot;आप&quot; &amp; हम &lt;1&gt; it&#39;s', 'hi')).toBe('आंगन और "आप" & हम <1> it\'s');
    expect(toText('<span translate="no">Aangan</span> ના', 'gu')).toBe('આંગણ ના');
    expect(toText('<scr<b>ipt>ab</scr<b>ipt> <b', 'hi')).not.toContain('<');
  });

  it('a very long line of "+" costs no time', () => {
    const signs = '+'.repeat(100_000);
    const start = performance.now();
    expect(toHtml(signs)).toBe(signs);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('newest Flash model first; the key goes in a header, never in the address; long texts in several requests, order kept', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).includes('pageSize')) return models('gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.10-flash-image', 'gemini-3.8-flash', 'gemini-3.8-pro', 'text-embedding-004');
      const body = JSON.parse(String(init?.body)) as { contents: [{ parts: [{ text: string }] }] };
      return answer((JSON.parse(body.contents[0].parts[0].text) as string[]).map((t) => `${t.slice(0, 5)}!`));
    });
    const adapter = new GeminiAdapter({ apiKey: 'key', url: URL_BASE });
    const many = Array.from({ length: 60 }, (_, i) => String(i).padStart(5, '0') + 'x'.repeat(300));
    expect(await adapter.translate(many, 'gu')).toEqual(many.map((t) => `${t.slice(0, 5)}!`));
    const [list, ...asked] = fetch.mock.calls;
    expect(list?.[0]).toBe(`${URL_BASE}/models?pageSize=1000`);
    expect(asked.length).toBeGreaterThan(1);
    for (const [url, init] of asked) {
      expect(url).toBe(`${URL_BASE}/models/gemini-3.8-flash:generateContent`);
      expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('key');
      expect(String(init?.body)).toContain('Gujarati');
    }
  });

  it('a model that is busy, not free or answers nonsense: the next one is asked; the log never has our text', async () => {
    const adapter = new GeminiAdapter({ apiKey: 'key', url: URL_BASE });
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(models('gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'));
    fetch.mockResolvedValueOnce(refusal(429, 'RATE_LIMIT_EXCEEDED')).mockResolvedValueOnce(answer(['one', 'too many'])).mockResolvedValueOnce(answer(['एक']));
    expect(await adapter.translate(['One'], 'hi')).toEqual(['एक']);
    expect(fetch.mock.calls.slice(1).map(([url]) => /models\/(.*):/.exec(String(url))?.[1])).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite']);
    fetch.mockImplementation(async () => refusal(400, 'API_KEY_INVALID'));
    const failed = await adapter.translate(['Our text'], 'hi').catch((e: Error) => e.message);
    expect(failed).toContain('gemini-3.8-flash: Gemini answered 400 API_KEY_INVALID');
    expect(failed).not.toMatch(/Our text|secret|key$/);
  });

  it('Microsoft: key and region in headers, 25 texts a request, order kept; the key check sends no text', async () => {
    const adapter = new AzureAdapter({ apiKey: 'key', region: 'centralindia', url: 'https://azure.test' });
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => new Response(JSON.stringify((JSON.parse(String(init?.body)) as { Text: string }[]).map(({ Text }) => ({ translations: [{ text: `${Text}!`, to: 'gu' }] })))));
    const many = Array.from({ length: 60 }, (_, i) => `Text ${i}`);
    expect(await adapter.translate(many, 'gu')).toEqual(many.map((t) => `${t}!`));
    expect(fetch).toHaveBeenCalledTimes(3);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://azure.test/translate?api-version=3.0&from=en&to=gu&textType=html');
    expect(new Headers(init?.headers).get('ocp-apim-subscription-key')).toBe('key');
    expect(new Headers(init?.headers).get('ocp-apim-subscription-region')).toBe('centralindia');

    fetch.mockImplementation(async () => new Response('{}', { status: 400 }));
    expect(await adapter.checkKeys()).toBe('ok');
    expect(fetch.mock.lastCall?.[1]?.body).toBe('[]');
    await expect(adapter.translate(['Our text'], 'hi')).rejects.toThrow('Azure answered 400');
    fetch.mockImplementation(async () => new Response('{}', { status: 401 }));
    expect(await adapter.checkKeys()).toBe('wrong-keys');
    fetch.mockImplementation(async () => new Response('{}', { status: 503 }));
    expect(await adapter.checkKeys()).toBe('unreachable');
    fetch.mockImplementation(async () => new Response('[]'));
    await expect(adapter.translate(['One'], 'hi')).rejects.toThrow('unknown answer');
    fetch.mockRejectedValue(new TypeError('network'));
    expect(await adapter.checkKeys()).toBe('unreachable');
  });

  it('key check: accepted, refused, not reachable', async () => {
    const adapter = new GeminiAdapter({ apiKey: 'key', url: URL_BASE });
    const fetch = vi.spyOn(globalThis, 'fetch');
    fetch.mockResolvedValueOnce(models());
    expect(await adapter.checkKeys()).toBe('ok');
    fetch.mockResolvedValueOnce(refusal(400, 'API_KEY_INVALID'));
    expect(await adapter.checkKeys()).toBe('wrong-keys');
    fetch.mockResolvedValueOnce(refusal(503, ''));
    expect(await adapter.checkKeys()).toBe('unreachable');
    fetch.mockRejectedValueOnce(new Error('down'));
    expect(await adapter.checkKeys()).toBe('unreachable');
  });

  it('a sentence that comes back in English is not taken; a short line may stay as it is', async () => {
    const database = { run: async () => 1 } as unknown as DatabaseService;
    const brand = { current: async () => ({ version: null, brand: OWN_BRAND }) } as unknown as BrandService;
    const translated = (out: string[]) => new TranslationService([{ id: 'gemini', translate: async () => out, checkKeys: async () => 'ok' }], database, brand).fromEnglish(['OTP', 'You must be 18 years or older'], ['hi']);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await expect(translated(['OTP', 'You must be 18 years or older'])).rejects.toThrow('TRANSLATE_FAILED');
    expect((await translated(['OTP', 'आपकी उम्र 18 वर्ष या उससे अधिक हो'])).hi).toEqual(['OTP', 'आपकी उम्र 18 वर्ष या उससे अधिक हो']);
  });

  it('settings: no key = off; another address only on a developer machine', () => {
    const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/x' };
    expect(loadConfig(base).translation).toBeNull();
    expect(loadConfig({ ...base, GEMINI_API_KEY: ' k ' }).translation).toEqual({ apiKey: 'k', url: 'https://generativelanguage.googleapis.com/v1beta' });
    expect(loadConfig({ ...base, GEMINI_API_KEY: 'k', GEMINI_API_URL: 'http://127.0.0.1:1' }).translation?.url).toBe('http://127.0.0.1:1');
  });
});
