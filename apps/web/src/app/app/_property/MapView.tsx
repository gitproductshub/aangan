'use client';

import type { Pin } from '@aangan/validation';
import type { Circle, Map as LeafletMap, TileLayer } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import styles from './Media.module.css';
import type { MapLook, MapProvider } from './useMap';

export interface View extends Pin {
  zoom: number;
}
/** "Somewhere in this circle": the best the phone could say. */
export interface Around extends Pin {
  metres: number;
}
const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noreferrer">${text}</a>`;
const OSM = `&copy; ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}`;
const CREDIT: Record<MapProvider, string> = { free: OSM, ola: `&copy; ${link('https://maps.olakrutrim.com', 'Ola Maps')} ${OSM}`, google: 'Google Maps' };
/** So many pictures in a row that did not come = this company does not answer. */
const LOST = 4;
const plain = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The map of the company `look` names. The pin always stands in the middle; to move the pin the map is moved under it. */
export function MapView({
  look,
  view,
  label,
  around = null,
  still = false,
  onMove,
  onTouch,
  onBroken,
}: {
  look: MapLook | null;
  view: View;
  label: string;
  around?: Around | null;
  /** Only to look at; with `around` the circle alone stands there, no pin. */
  still?: boolean;
  onMove?: (view: View) => void;
  /** Somebody moves it by hand. */
  onTouch?: () => void;
  /** Its pictures do not come. */
  onBroken: () => void;
}) {
  const t = useMessages().property.map;
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const [kit, setKit] = useState<typeof import('leaflet') | null>(null);
  const tell = useRef({ onMove, onTouch, onBroken });
  useEffect(() => {
    tell.current = { onMove, onTouch, onBroken };
  });
  useEffect(() => {
    let gone = false;
    // Only loaded where a map is really shown.
    void import('leaflet').then(({ default: L }) => {
      if (gone || !box.current) return;
      const on = !still;
      const made = L.map(box.current, { zoomControl: false, dragging: on, scrollWheelZoom: on ? 'center' : false, touchZoom: on ? 'center' : false, doubleClickZoom: on ? 'center' : false, keyboard: on, boxZoom: false }).setView([view.lat, view.lng], view.zoom);
      made.attributionControl.setPrefix(false);
      made.on('moveend', () => {
        const { lat, lng } = made.getCenter();
        tell.current.onMove?.({ lat, lng, zoom: made.getZoom() });
      });
      made.on('dragstart', () => tell.current.onTouch?.());
      map.current = made;
      setKit(L);
    });
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
      setKit(null);
    };
    // Made once; later places come below.
  }, [still]);
  // The pictures: changed without touching the place, so a pin stays where it is.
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
      if (lost === LOST && look.provider !== 'free') tell.current.onBroken();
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
  }, [kit, look]);
  useEffect(() => {
    const on = map.current;
    if (!kit || !on || !around) return;
    const circle: Circle = kit.circle([around.lat, around.lng], { radius: around.metres, interactive: false, className: styles.around }).addTo(on);
    return () => {
      if (map.current === on) circle.remove();
    };
  }, [kit, around]);
  useEffect(() => {
    const on = map.current;
    if (!on) return;
    const at = on.getCenter();
    // Its own report of a move comes back here: nothing to do then.
    if (on.getZoom() !== view.zoom || Math.abs(at.lat - view.lat) > 1e-6 || Math.abs(at.lng - view.lng) > 1e-6) on.setView([view.lat, view.lng], view.zoom);
  }, [kit, view.lat, view.lng, view.zoom]);
  // At once: while it still glides to one zoom, the map would not hear the next tap.
  const zoom = (by: number) => map.current?.setZoom(map.current.getZoom() + by, { animate: false });
  return (
    <div className={`${styles.map} ${still ? styles.still : ''}`} role="group" aria-label={label}>
      <div ref={box} className={styles.mapBox} />
      {still ? null : (
        // Our own: the two of Leaflet are small links, and a link closes an open card.
        <div className={styles.zoom}>
          <button type="button" aria-label={t.zoomIn} onClick={() => zoom(1)}>
            <Icon path="M12 5v14M5 12h14" size={20} strokeWidth={2.4} />
          </button>
          <button type="button" aria-label={t.zoomOut} onClick={() => zoom(-1)}>
            <Icon path="M5 12h14" size={20} strokeWidth={2.4} />
          </button>
        </div>
      )}
      {still && around ? null : (
        <svg className={styles.pin} width="36" height="44" viewBox="0 0 36 44" aria-hidden="true">
          <path d="M18 43C18 43 33 28 33 16.5A15 15 0 0 0 3 16.5C3 28 18 43 18 43Z" />
          <circle cx="18" cy="16.5" r="5.5" />
        </svg>
      )}
    </div>
  );
}
