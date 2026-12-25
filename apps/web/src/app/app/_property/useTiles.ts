'use client';

import type { Map as LeafletMap, TileLayer } from 'leaflet';
import { type RefObject, useEffect, useRef } from 'react';
import type { MapLook, MapProvider } from './useMap';

const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noreferrer">${text}</a>`;
const OSM = `&copy; ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}`;
const CREDIT: Record<MapProvider, string> = { free: OSM, ola: `&copy; ${link('https://maps.olakrutrim.com', 'Ola Maps')} ${OSM}`, google: 'Google Maps' };
/** So many pictures in a row that did not come = this company does not answer. */
const LOST = 4;
const plain = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export type LeafletKit = typeof import('leaflet');

/** The pictures of the map, by the company `look` names: changed without touching the place, so a pin stays where it is. */
export function useTiles(kit: LeafletKit | null, map: RefObject<LeafletMap | null>, look: MapLook | null, onBroken: () => void) {
  const tell = useRef(onBroken);
  useEffect(() => {
    tell.current = onBroken;
  });
  useEffect(() => {
    const on = map.current;
    if (!kit || !on || !look) return;
    let lost = 0;
    let gone = false;
    let names = '';
    const layer: TileLayer = kit.tileLayer(look.tiles, { maxZoom: look.maxZoom, attribution: CREDIT[look.provider] });
    layer.on('tileload', () => (lost = 0));
    layer.on('tileerror', () => {
      lost += 1;
      if (lost === LOST && look.provider !== 'free') tell.current();
    });
    layer.addTo(on);
    on.setMaxZoom(look.maxZoom);
    // Google: the names of its sources for just this piece of the map must stand on it.
    const { credits } = look;
    const nameSources = () => {
      if (!credits) return;
      const b = on.getBounds();
      const at: Record<string, number> = { zoom: on.getZoom(), north: b.getNorth(), south: b.getSouth(), east: b.getEast(), west: b.getWest() };
      void fetch(credits.replace(/\{(zoom|north|south|east|west)\}/g, (_, k: string) => String(at[k])))
        .then((res) => (res.ok ? (res.json() as Promise<{ copyright?: unknown }>) : null))
        .then((answer) => {
          if (gone || typeof answer?.copyright !== 'string') return;
          if (names) on.attributionControl.removeAttribution(names);
          names = plain(answer.copyright);
          on.attributionControl.addAttribution(names);
        })
        .catch(() => undefined);
    };
    nameSources();
    on.on('moveend', nameSources);
    return () => {
      gone = true;
      // The whole map may be gone already.
      if (map.current !== on) return;
      on.off('moveend', nameSources);
      if (names) on.attributionControl.removeAttribution(names);
      layer.remove();
    };
  }, [kit, map, look]);
}
