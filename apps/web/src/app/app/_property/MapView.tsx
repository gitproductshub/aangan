'use client';

import type { Pin } from '@aangan/validation';
import type { Map as LeafletMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { MAP_TILES } from '../../../lib/csp';
import styles from './Media.module.css';

export interface View extends Pin {
  zoom: number;
}
const CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

/** The free map of OpenStreetMap (no key). The pin always stands in the middle; to move the pin the map is moved under it. */
export function MapView({ view, label, still = false, onMove }: { view: View; label: string; /** Only to look at. */ still?: boolean; onMove?: (view: View) => void }) {
  const t = useMessages().property.map;
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const moved = useRef(onMove);
  useEffect(() => {
    moved.current = onMove;
  });
  useEffect(() => {
    let gone = false;
    // Only loaded where a map is really shown.
    void import('leaflet').then(({ default: L }) => {
      if (gone || !box.current) return;
      const on = !still;
      const made = L.map(box.current, { zoomControl: false, dragging: on, scrollWheelZoom: on ? 'center' : false, touchZoom: on ? 'center' : false, doubleClickZoom: on ? 'center' : false, keyboard: on, boxZoom: false }).setView([view.lat, view.lng], view.zoom);
      made.attributionControl.setPrefix(false);
      L.tileLayer(`${MAP_TILES}/{z}/{x}/{y}.png`, { maxZoom: 19, attribution: CREDIT }).addTo(made);
      made.on('moveend', () => {
        const { lat, lng } = made.getCenter();
        moved.current?.({ lat, lng, zoom: made.getZoom() });
      });
      map.current = made;
    });
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
    };
    // Made once; later places come below.
  }, [still]);
  useEffect(() => {
    const now = map.current;
    if (!now) return;
    const at = now.getCenter();
    // Its own report of a move comes back here: nothing to do then.
    if (now.getZoom() !== view.zoom || Math.abs(at.lat - view.lat) > 1e-6 || Math.abs(at.lng - view.lng) > 1e-6) now.setView([view.lat, view.lng], view.zoom);
  }, [view.lat, view.lng, view.zoom]);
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
      <svg className={styles.pin} width="36" height="44" viewBox="0 0 36 44" aria-hidden="true">
        <path d="M18 43C18 43 33 28 33 16.5A15 15 0 0 0 3 16.5C3 28 18 43 18 43Z" />
        <circle cx="18" cy="16.5" r="5.5" />
      </svg>
    </div>
  );
}
