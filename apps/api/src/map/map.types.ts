import type { KeyCheck } from '../common/key-check.js';
import type { Locale } from '../common/locale.js';

/** Map companies (owner, 25/12/2026). "free" = OpenStreetMap, without a key, so there is always a map. */
export const MAP_PROVIDERS = ['ola', 'google', 'free'] as const;
export type MapProviderId = (typeof MAP_PROVIDERS)[number];

/** What the website needs to draw the map of one company. */
export interface MapLook {
  provider: MapProviderId;
  /** Address of the pictures, with {z}, {x} and {y}. */
  tiles: string;
  maxZoom: number;
  /** Address of the names that must stand on the map (Google), with {zoom}, {north}, {south}, {east} and {west}. */
  credits: string | null;
  /** true = places come while typing; false = only after "Search" (rule of the free search, bill of Google). */
  typing: boolean;
}

export interface MapAsk {
  text: string;
  /** Middle of the map the person looks at. */
  lat: number;
  lng: number;
  city: string | null;
  locale: Locale;
}

export interface MapPlace {
  name: string;
  /** The rest of the address. */
  detail: string;
  lat: number;
  lng: number;
}

export interface MapPicture {
  type: string;
  body: Buffer;
  /** How long the company says it may be kept. */
  keep: string | null;
}

/** limit = used up or too fast; keys = our key is refused; down = no answer; busy = many ask at this moment. */
export type MapProblem = 'limit' | 'keys' | 'down' | 'busy';

export class MapError extends Error {
  constructor(
    readonly problem: MapProblem,
    reason: string,
  ) {
    super(reason);
  }
}

/** One map company: its map AND its search, never the search of one on the map of another (Google's terms). */
export interface MapAdapter {
  readonly id: MapProviderId;
  look(): Promise<MapLook>;
  search(ask: MapAsk): Promise<MapPlace[]>;
  /** Only for a company whose key must never reach a browser: its pictures come through our server. */
  picture?(z: number, x: number, y: number): Promise<MapPicture>;
  checkKeys(): Promise<KeyCheck>;
}

export const MAP_ADAPTERS = Symbol('MAP_ADAPTERS');
export const MAX_PLACES = 6;
