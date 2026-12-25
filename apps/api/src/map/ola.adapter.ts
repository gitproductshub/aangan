import type { KeyCheck } from '../common/key-check.js';
import type { OlaMapsConfig } from '../config.js';
import { askJson, askMap, checkMap, pointOf, words } from './map-fetch.js';
import { type MapAdapter, type MapAsk, MapError, type MapLook, type MapPicture, type MapPlace, MAX_PLACES } from './map.types.js';
import { pictureLink } from './picture-links.js';

const WHO = 'Ola Maps';
const STYLE = 'default-light-standard';
const MOST_BYTES = 3_000_000;
/** Places near what the person looks at come first. */
const NEAR_M = 30_000;
const JUNAGADH = { lat: 21.5222, lng: 70.4579 };

interface Prediction {
  description?: unknown;
  structured_formatting?: { main_text?: unknown; secondary_text?: unknown };
  geometry?: { location?: { lat?: unknown; lng?: unknown } };
}

/**
 * Ola Maps (owner, 25/12/2026: he starts with it, Google asks for a card). Its key only goes into the address of a request, so
 * the browser never gets one: the pictures come through our server (`map/pictures`).
 */
export class OlaMapAdapter implements MapAdapter {
  readonly id = 'ola';

  constructor(
    private readonly config: OlaMapsConfig,
    private readonly secret: string,
  ) {}

  async look(): Promise<MapLook> {
    return { provider: this.id, tiles: pictureLink(this.secret), maxZoom: 19, credits: null, typing: true };
  }

  async search({ text, lat, lng }: MapAsk): Promise<MapPlace[]> {
    const url = this.address('places/v1/autocomplete', { input: text, location: `${lat},${lng}`, radius: String(NEAR_M) });
    const answer = (await askJson(WHO, url)) as { predictions?: Prediction[] } | null;
    const found = Array.isArray(answer?.predictions) ? answer.predictions : [];
    return found
      .flatMap((p) => {
        const at = pointOf(p.geometry?.location?.lat, p.geometry?.location?.lng);
        const name = words(p.structured_formatting?.main_text, 120) || words(p.description, 120);
        return at && name ? [{ name, detail: words(p.structured_formatting?.secondary_text, 200), ...at }] : [];
      })
      .slice(0, MAX_PLACES);
  }

  async picture(z: number, x: number, y: number): Promise<MapPicture> {
    const res = await askMap(WHO, this.address(`tiles/v1/styles/${STYLE}/${z}/${x}/${y}.png`));
    const type = res.headers.get('content-type')?.split(';')[0] ?? '';
    if (!/^image\/(png|webp|jpeg)$/.test(type)) throw new MapError('down', `${WHO} sent no picture`);
    const body = Buffer.from(await res.arrayBuffer().catch(() => new ArrayBuffer(0)));
    if (body.length === 0 || body.length > MOST_BYTES) throw new MapError('down', `${WHO} sent a broken picture`);
    return { type, body, keep: res.headers.get('cache-control') };
  }

  /** The map and the search: a key can be good for one of the two only. */
  checkKeys(): Promise<KeyCheck> {
    return checkMap(async () => {
      await this.picture(12, 2849, 1797);
      await this.search({ text: 'Zanzarda Road', ...JUNAGADH, city: null, locale: 'en' });
    });
  }

  private address(path: string, query: Record<string, string> = {}): URL {
    const url = new URL(`${this.config.url}/${path}`);
    for (const [name, value] of Object.entries({ ...query, api_key: this.config.apiKey })) url.searchParams.set(name, value);
    return url;
  }
}
