'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { MAP_TILES } from '../../../lib/csp';
import { api } from '../../../lib/api';

/** Our first city: where a map starts. */
export const JUNAGADH = { lat: 21.5222, lng: 70.4579, zoom: 13 };
export type MapProvider = 'ola' | 'google' | 'free';
export interface MapLook {
  provider: MapProvider;
  tiles: string;
  maxZoom: number;
  credits: string | null;
  typing: boolean;
}
export interface FoundPlace {
  name: string;
  detail: string;
  lat: number;
  lng: number;
}
export type Search = (q: string, near: { lat: number; lng: number }, city: string | null) => Promise<{ places: FoundPlace[] } | { problem: 'busy' | 'off' }>;

/** The free map is always there, also when our own server does not answer. */
const FREE: MapLook = { provider: 'free', tiles: `${MAP_TILES}/{z}/{x}/{y}.png`, maxZoom: 19, credits: null, typing: false };
const KEEP_MS = 5 * 60_000;
let kept: { look: MapLook; at: number } | null = null;

/**
 * Which company draws the map (Super Admin's switch), and its own search: places of one company never stand on the map of another.
 * `path`: the website asks without a login. `trying`: this company only, as Super Admin tries it; nothing takes its place then.
 */
export function useMap(trying?: MapProvider, path: '/map/look' | '/site/map-look' = '/map/look'): { look: MapLook | null; failed: boolean; broken: () => void; search: Search } {
  const { locale } = usePreferences();
  const [state, setState] = useState<{ of: MapProvider | undefined; look: MapLook | null; failed: boolean }>(() => ({ of: trying, look: !trying && kept && Date.now() - kept.at < KEEP_MS ? kept.look : null, failed: false }));
  // Another company is tried now: the map of the one before must not stay.
  const now = state.of === trying ? state : { of: trying, look: null, failed: false };
  const { look } = now;
  const missing = !look && !now.failed;
  useEffect(() => {
    if (!missing) return;
    let gone = false;
    void api<MapLook>(trying ? `/admin/map/look?provider=${trying}` : path).then((res) => {
      if (gone) return;
      // Google counts every opened map, so its address is not kept.
      if (res.ok && !trying && res.data.provider !== 'google') kept = { look: res.data, at: Date.now() };
      setState({ of: trying, look: res.ok ? res.data : trying ? null : FREE, failed: !res.ok });
    });
    return () => {
      gone = true;
    };
  }, [missing, path, trying]);

  /** The pictures do not come: the free map takes over on this phone. */
  const broken = useCallback(() => {
    if (trying) return setState({ of: trying, look: null, failed: true });
    kept = null;
    setState({ of: undefined, look: FREE, failed: false });
  }, [trying]);

  const free = look?.provider === 'free';
  const latest = useRef(0);
  const search = useCallback<Search>(
    async (q, near, city) => {
      const mine = ++latest.current;
      const query = new URLSearchParams({ q, lat: near.lat.toFixed(5), lng: near.lng.toFixed(5), lang: locale, ...(city ? { city } : {}), ...(trying ? { provider: trying } : free ? { provider: 'free' } : {}) });
      const res = await api<{ provider: MapProvider; places: FoundPlace[] }>(`${trying ? '/admin/map/search' : '/map/search'}?${query}`);
      if (!res.ok) return { problem: res.error.code === 'MAP_BUSY' ? 'busy' : 'off' };
      if (!trying && res.data.provider === 'free' && !free && mine === latest.current) broken();
      return { places: res.data.places };
    },
    [broken, free, locale, trying],
  );
  return { look, failed: now.failed, broken, search };
}
