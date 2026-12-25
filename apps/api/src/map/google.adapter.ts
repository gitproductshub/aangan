import type { KeyCheck } from '../common/key-check.js';
import type { GoogleMapsConfig } from '../config.js';
import { askJson, checkMap, pointOf, words } from './map-fetch.js';
import { type MapAdapter, type MapAsk, MapError, type MapLook, type MapPlace, MAX_PLACES } from './map.types.js';

const WHO = 'Google Maps';
const DAY_MS = 86_400_000;
const NEAR_M = 30_000;

/**
 * Google Maps: the pictures of the Map Tiles API and the text search of the Places API (New). Two keys: the one for the pictures is seen
 * by the browser and is limited to our website in Google Cloud ("Websites"); the one for the search never leaves the server.
 */
export class GoogleMapAdapter implements MapAdapter {
  readonly id = 'google';
  private session: { id: string; until: number } | null = null;

  constructor(
    private readonly config: GoogleMapsConfig,
    /** Our own website: Google checks it for the key of the browser. */
    private readonly website: string | null,
  ) {}

  async look(): Promise<MapLook> {
    const key = `session=${encodeURIComponent(await this.sessionId())}&key=${encodeURIComponent(this.config.browserKey)}`;
    return {
      provider: this.id,
      tiles: `${this.config.tilesUrl}/v1/2dtiles/{z}/{x}/{y}?${key}`,
      maxZoom: 21,
      credits: `${this.config.tilesUrl}/tile/v1/viewport?${key}&zoom={zoom}&north={north}&south={south}&east={east}&west={west}`,
      typing: false,
    };
  }

  async search({ text, lat, lng, locale }: MapAsk): Promise<MapPlace[]> {
    const answer = (await askJson(WHO, `${this.config.placesUrl}/v1/places:searchText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.config.serverKey, 'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location' },
      body: JSON.stringify({ textQuery: text, languageCode: locale, regionCode: 'IN', pageSize: MAX_PLACES, locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: NEAR_M } } }),
    })) as { places?: { displayName?: { text?: unknown }; formattedAddress?: unknown; location?: { latitude?: unknown; longitude?: unknown } }[] } | null;
    const found = Array.isArray(answer?.places) ? answer.places : [];
    return found
      .flatMap((p) => {
        const at = pointOf(p.location?.latitude, p.location?.longitude);
        const name = words(p.displayName?.text, 120);
        return at && name ? [{ name, detail: words(p.formattedAddress, 200), ...at }] : [];
      })
      .slice(0, MAX_PLACES);
  }

  /** Only the pictures: a search is billed. */
  checkKeys(): Promise<KeyCheck> {
    return checkMap(() => this.newSession());
  }

  private async sessionId(): Promise<string> {
    if (!this.session || this.session.until < Date.now() + DAY_MS) this.session = await this.newSession();
    return this.session.id;
  }

  private async newSession(): Promise<{ id: string; until: number }> {
    const answer = (await askJson(WHO, `${this.config.tilesUrl}/v1/createSession?key=${encodeURIComponent(this.config.browserKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(this.website ? { Referer: `${this.website}/` } : {}) },
      body: JSON.stringify({ mapType: 'roadmap', language: 'en-IN', region: 'IN' }),
    })) as { session?: unknown; expiry?: unknown } | null;
    const until = Number(answer?.expiry) * 1000;
    if (typeof answer?.session !== 'string' || !Number.isFinite(until)) throw new MapError('down', `${WHO} gave no session`);
    return { id: answer.session, until };
  }
}
