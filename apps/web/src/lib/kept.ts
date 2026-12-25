/**
 * "No internet" (Common p4; Phase 3.10): the properties a customer opened or saved stay on his phone for a while, so the offline page
 * (public/offline.js) shows them without internet. Kept is what every buyer sees, ready to read, with small photos: no phone number, no name of
 * the owner, nothing of the account. Only where the login stays too ("Remember me"); gone with the log out.
 */
export const KEPT = 'aangan-kept';
const LIST = '/kept/list';
const MOST = 30;
const MOST_PHOTOS = 5;
const DAYS_MS = 30 * 24 * 3_600_000;

export interface KeptProperty {
  id: string;
  title: string;
  price: string;
  place: string;
  /** Sold, rented out or in talks, as it was then. */
  state: string;
  facts: [string, string][];
  words: string;
  saved: boolean;
}
interface Item extends KeptProperty {
  at: number;
  photos: number;
}
interface List {
  /** Whose; for another member everything goes. */
  of: string;
  items: Item[];
}

const photoKey = (id: string, n: number) => `/kept/${id}/${n}`;
const answer = (list: List) => new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } });
const read = async (cache: Cache): Promise<List | null> => ((await cache.match(LIST))?.json() as Promise<List> | undefined) ?? null;

/** One after the other, so two at the same time never lose something; a phone that cannot keep anything goes on without. */
let line: Promise<unknown> = Promise.resolve();
const next = <T>(work: () => Promise<T>): Promise<T | null> => {
  const mine = line.then(() => (typeof caches === 'undefined' ? null : work())).catch(() => null);
  line = mine;
  return mine;
};
async function write(cache: Cache, of: string, items: Item[]): Promise<void> {
  const fresh = items.filter((i) => Date.now() - i.at < DAYS_MS).sort((a, b) => Number(b.saved) - Number(a.saved) || b.at - a.at);
  const stay = fresh.slice(0, MOST);
  await cache.put(LIST, answer({ of, items: stay }));
  const gone = new Set(items.filter((i) => !stay.includes(i)).map((i) => i.id));
  if (gone.size > 0) for (const key of await cache.keys()) if (gone.has(new URL(key.url).pathname.split('/')[2] ?? '')) await cache.delete(key);
}

/** As it is now; the same one kept before is replaced. */
export const keepProperty = (of: string, property: KeptProperty, photos: readonly string[]) =>
  next(async () => {
    const cache = await caches.open(KEPT);
    let n = 0;
    // Only from our own address, where the photos live.
    for (const url of photos.filter((p) => new URL(p, window.location.href).origin === window.location.origin).slice(0, MOST_PHOTOS)) {
      const res = await fetch(url).catch(() => null);
      if (res?.ok) await cache.put(photoKey(property.id, n++), res);
    }
    const list = await read(cache);
    const others = list?.of === of ? list.items.filter((i) => i.id !== property.id) : [];
    await write(cache, of, [...others, { ...property, at: Date.now(), photos: n }]);
  });

/** `change` = null: it is not open any more. */
export const changeKept = (id: string, change: { saved: boolean } | null) =>
  next(async () => {
    const cache = await caches.open(KEPT);
    const list = await read(cache);
    if (!list?.items.some((i) => i.id === id)) return;
    await write(cache, list.of, list.items.map((i) => (i.id !== id ? i : change ? { ...i, ...change } : { ...i, at: 0 })));
  });

/** What is kept of this member; what another one left goes. */
export const keptIds = (of: string) =>
  next(async () => {
    if (!(await caches.has(KEPT))) return [];
    const list = await read(await caches.open(KEPT));
    if (list && list.of !== of) await caches.delete(KEPT);
    return list?.of === of ? list.items.map((i) => i.id) : [];
  });

export const dropKept = () => next(() => caches.delete(KEPT));
