import { keyedHash } from '../common/crypto.js';
import type { KeyCheck } from '../common/key-check.js';
import type { FreeMapConfig } from '../config.js';
import type { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { askJson, pointOf, words } from './map-fetch.js';
import { type MapAdapter, type MapAsk, MapError, type MapLook, type MapPlace, MAX_PLACES } from './map.types.js';

const WHO = 'OpenStreetMap';
/** Rules of the free search: at most one request a second for all of us together, never while typing, answers are kept. */
const GAP_MS = 1_100;
const MOST_WAITING = 4;
const KEEP_DAYS = 30;
/** About 15 km to each side of what the person looks at. */
const NEAR_DEG = 0.15;

interface Hit {
  name?: unknown;
  display_name?: unknown;
  lat?: unknown;
  lon?: unknown;
}

/** The free map and the free search of OpenStreetMap (no key, no bill): the map there always is. */
export class FreeMapAdapter implements MapAdapter {
  readonly id = 'free';
  private next = 0;

  constructor(
    private readonly config: FreeMapConfig,
    private readonly database: DatabaseService,
    private readonly secret: string,
  ) {}

  async look(): Promise<MapLook> {
    return { provider: this.id, tiles: `${this.config.tilesUrl}/{z}/{x}/{y}.png`, maxZoom: 19, credits: null, typing: false };
  }

  async search(ask: MapAsk): Promise<MapPlace[]> {
    const city = ask.city && !ask.text.toLowerCase().includes(ask.city.toLowerCase()) ? ask.city : null;
    // With the city first: "Station Road" is in every city.
    const inCity = city ? await this.kept({ ...ask, text: `${ask.text}, ${city}` }) : [];
    return inCity.length > 0 ? inCity : this.kept(ask);
  }

  async checkKeys(): Promise<KeyCheck> {
    return 'ok';
  }

  private async kept(ask: MapAsk): Promise<MapPlace[]> {
    const near = [ask.lat, ask.lng].map((n) => n.toFixed(1)).join('/');
    // Only a keyed hash: nobody can read in the database what was looked for.
    const id = keyedHash(this.secret, 'map-search', `${ask.locale}|${near}|${ask.text.toLowerCase()}`);
    const known = await this.database.run({ kind: 'system', reason: 'kept map search' }, (db) =>
      db.mapSearch.findFirst({ where: { id, createdAt: { gt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } }, select: { places: true } }),
    );
    if (known) return known.places as unknown as MapPlace[];
    const places = await this.ask(ask);
    await this.database.run({ kind: 'system', reason: 'keep map search' }, async (db) => {
      const row = { places: places as unknown as Prisma.InputJsonValue, createdAt: new Date() };
      await db.mapSearch.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } } });
      await db.mapSearch.upsert({ where: { id }, create: { id, ...row }, update: row });
    });
    return places;
  }

  private async ask({ text, lat, lng, locale }: MapAsk): Promise<MapPlace[]> {
    await this.turn();
    const url = new URL(`${this.config.searchUrl}/search`);
    const query = {
      q: text,
      format: 'jsonv2',
      countrycodes: 'in',
      limit: String(MAX_PLACES),
      viewbox: [lng - NEAR_DEG, lat + NEAR_DEG, lng + NEAR_DEG, lat - NEAR_DEG].map((n) => n.toFixed(4)).join(','),
      'accept-language': locale === 'en' ? 'en' : `${locale},en`,
    };
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    const answer = await askJson(WHO, url, { headers: { 'User-Agent': this.config.clientName } });
    const found = Array.isArray(answer) ? (answer as Hit[]) : [];
    return found.flatMap((h) => {
      const at = pointOf(h.lat, h.lon);
      const whole = words(h.display_name, 300);
      const name = words(h.name, 120) || (whole.split(',')[0] ?? '');
      const detail = whole.startsWith(`${name}, `) ? whole.slice(name.length + 2) : whole;
      return at && name ? [{ name, detail: detail.slice(0, 200), ...at }] : [];
    });
  }

  /** Everybody one after the other; too many waiting = "try again" instead of a long wait. */
  private async turn(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, this.next);
    if (at - now > GAP_MS * MOST_WAITING) throw new MapError('busy', `${WHO}: too many searches at once`);
    this.next = at + GAP_MS;
    if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
  }
}
