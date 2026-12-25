import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeKept, dropKept, KEPT, keepProperty, type KeptProperty, keptIds } from './kept';

/** The Cache API in memory: names -> path -> answer. */
const store = new Map<string, Map<string, Response>>();
const pathOf = (key: string | Request) => new URL(typeof key === 'string' ? key : key.url, 'https://aangan.test').pathname;
const open = (name: string) => {
  const files = store.get(name) ?? new Map<string, Response>();
  store.set(name, files);
  return {
    match: async (key: string) => files.get(pathOf(key))?.clone(),
    put: async (key: string, res: Response) => void files.set(pathOf(key), res),
    delete: async (key: Request) => files.delete(pathOf(key)),
    keys: async () => [...files.keys()].map((path) => ({ url: `https://aangan.test${path}` })),
  };
};
const one = (id: string, saved = false): KeptProperty => ({ id, title: '3 BHK Flat', price: '₹45 lakh', place: 'Junagadh', state: '', facts: [], words: '', saved });
const files = () => [...(store.get(KEPT)?.keys() ?? [])].sort();

describe('properties kept for "no internet" (Phase 3.10)', () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('caches', { open: async (name: string) => open(name), has: async (name: string) => store.has(name), delete: async (name: string) => store.delete(name) });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('photo')));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('text and at most 5 small photos; one that is gone takes its photos with it; the log out takes all', async () => {
    await keepProperty('me', one('a'), ['1', '2', '3', '4', '5', '6', '7']);
    await keepProperty('me', one('b'), ['1']);
    expect(await keptIds('me')).toEqual(['b', 'a']);
    expect(files()).toEqual(['/kept/a/0', '/kept/a/1', '/kept/a/2', '/kept/a/3', '/kept/a/4', '/kept/b/0', '/kept/list']);
    await changeKept('a', null);
    expect(await keptIds('me')).toEqual(['b']);
    expect(files()).toEqual(['/kept/b/0', '/kept/list']);
    await dropKept();
    expect(store.has(KEPT)).toBe(false);
  });

  it('nothing of one member stays for the next one on the same phone', async () => {
    await keepProperty('me', one('a'), []);
    expect(await keptIds('other')).toEqual([]);
    expect(store.has(KEPT)).toBe(false);
    await keepProperty('me', one('a'), []);
    await keepProperty('other', one('b'), []);
    expect(await keptIds('other')).toEqual(['b']);
  });

  it('30 at most, the saved ones first; after 30 days it is not shown any more', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    await keepProperty('me', one('old', true), []);
    for (let i = 0; i < 31; i++) {
      vi.advanceTimersByTime(1000);
      await keepProperty('me', one(`p${i}`), []);
    }
    const ids = (await keptIds('me')) ?? [];
    expect(ids).toHaveLength(30);
    expect(ids[0]).toBe('old');
    expect(ids).not.toContain('p0');
    vi.advanceTimersByTime(31 * 24 * 3_600_000);
    await keepProperty('me', one('new'), []);
    expect(await keptIds('me')).toEqual(['new']);
  });

  it('a phone that cannot keep anything goes on without', async () => {
    vi.stubGlobal('caches', { open: async () => Promise.reject(new Error('no room')), has: async () => true, delete: async () => false });
    await expect(keepProperty('me', one('a'), [])).resolves.toBeNull();
    vi.stubGlobal('caches', undefined);
    await expect(keptIds('me')).resolves.toBeNull();
  });
});
