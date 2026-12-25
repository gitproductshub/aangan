'use client';

import type { Map as LeafletMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { priceText, rupees } from '../../../lib/money';
import media from '../../app/_property/Media.module.css';
import { nameIn, titleOf } from '../../app/_property/property-types';
import { JUNAGADH, useMap } from '../../app/_property/useMap';
import { type LeafletKit, useTiles } from '../../app/_property/useTiles';
import { groupPins } from './map-pins';
import styles from './SiteMap.module.css';
import type { SiteMapAnswer, SitePin, SiteSpot } from './site-types';
import { SpotCard } from './SpotCard';
import { useAnswer } from './useAnswer';

/** Nearer than this the circle of 500 m would fill the screen. */
const NEAREST = 16;
const START = 14;
/** Where the map stood, for who comes Back from a property. */
let left: { path: string; lat: number; lng: number; zoom: number } | null = null;

/** Map view of the search (Website-LOCKED.dc.html; Phase 4.3): each property as its price, in a circle of about 500 m; never the exact place. */
export function SiteMap({ path, here, total }: { path: string; here: { lat: number; lng: number } | null; total: number }) {
  const { messages, locale } = usePreferences();
  const { site: t, property } = messages;
  const router = useRouter();
  const { data, failed, again } = useAnswer<SiteMapAnswer>(null, path);
  const { look, broken } = useMap(undefined, '/site/map-look');
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const [kit, setKit] = useState<LeafletKit | null>(null);
  const [zoom, setZoom] = useState(JUNAGADH.zoom);
  const [open, setOpen] = useState<SitePin[] | null>(null);
  useEffect(() => {
    let gone = false;
    void import('leaflet').then(({ default: L }) => {
      if (gone || !box.current) return;
      // The wheel belongs to the page; the map has its own buttons, a double click and two fingers.
      const made = L.map(box.current, { zoomControl: false, scrollWheelZoom: false, boxZoom: false }).setView([JUNAGADH.lat, JUNAGADH.lng], JUNAGADH.zoom);
      made.attributionControl.setPrefix(false);
      made.on('zoomend', () => setZoom(made.getZoom()));
      map.current = made;
      setKit(L);
    });
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
      setKit(null);
    };
  }, []);
  useTiles(kit, map, look, broken);

  const spots = data?.spots;
  // Another search: the map goes to what was found.
  useEffect(() => {
    const on = map.current;
    if (!kit || !on || !spots) return;
    if (left?.path === path) on.setView([left.lat, left.lng], left.zoom, { animate: false });
    else if (spots.length || here) on.fitBounds(kit.latLngBounds([...spots, ...(here ? [here] : [])].map((s) => [s.lat, s.lng])), { paddingTopLeft: [70, 56], paddingBottomRight: [56, 70], maxZoom: START, animate: false });
    const stay = () => {
      const { lat, lng } = on.getCenter();
      left = { path, lat, lng, zoom: on.getZoom() };
    };
    on.on('moveend', stay);
    return () => void on.off('moveend', stay);
  }, [kit, spots, here, path]);
  useEffect(() => {
    const on = map.current;
    if (!kit || !on || !here) return;
    // Above the circles, below the pins.
    const me = kit.circleMarker([here.lat, here.lng], { radius: 8, pane: 'shadowPane', interactive: false, className: styles.me }).addTo(on);
    return () => {
      if (map.current === on) me.remove();
    };
  }, [kit, here]);
  useEffect(() => {
    const on = map.current;
    if (!kit || !on || !spots) return;
    const layer = kit.layerGroup().addTo(on);
    for (const s of spots) kit.circle([s.lat, s.lng], { radius: s.metres, interactive: false, className: styles.around }).addTo(layer);
    for (const group of groupPins(spots, (s) => on.project([s.lat, s.lng], zoom))) {
      const [first] = group as [SiteSpot, ...SiteSpot[]];
      const items = group.flatMap((s) => s.items);
      const [one] = items as [SitePin, ...SitePin[]];
      const price = one.price === null ? titleOf(one, property, locale) : one.purpose === 'RENT' ? rupees(one.price) : priceText(one.price, t.money);
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = styles.pin ?? '';
      pin.textContent = items.length > 1 ? fill(t.pins, { n: items.length }) : price;
      if (items.length === 1) pin.setAttribute('aria-label', `${[titleOf(one, property, locale), one.area && nameIn(one.area, locale)].filter(Boolean).join(', ')}, ${price}`);
      kit
        .marker([first.lat, first.lng], { icon: kit.divIcon({ html: pin, className: styles.spot, iconSize: [0, 0] }), keyboard: false })
        .on('click', () => {
          if (items.length === 1) return router.push(`/property/${one.id}`);
          if (group.length === 1 || on.getZoom() >= NEAREST) return setOpen(items);
          on.fitBounds(kit.latLngBounds(group.map((s) => [s.lat, s.lng])), { padding: [70, 70], maxZoom: NEAREST });
        })
        .addTo(layer);
    }
    return () => {
      if (map.current === on) layer.remove();
    };
  }, [kit, spots, zoom, locale, property, router, t]);

  const shown = spots?.reduce((n, s) => n + s.items.length, 0) ?? 0;
  const by = (step: number) => map.current?.setZoom(map.current.getZoom() + step, { animate: false });
  const words = !data ? null : data.placed === 0 ? (total ? t.noneOnMap : null) : shown < data.placed ? fill(t.firstOnMap, { n: shown }) : data.placed < total ? fill(t.someOnMap, { a: data.placed, b: total }) : null;
  return (
    <>
      <div className={styles.map} role="group" aria-label={t.map} aria-busy={!data && !failed}>
        <div ref={box} className={styles.box} />
        <div className={media.zoom}>
          <button type="button" aria-label={property.map.zoomIn} onClick={() => by(1)}>
            <Icon path="M12 5v14M5 12h14" size={20} strokeWidth={2.4} />
          </button>
          <button type="button" aria-label={property.map.zoomOut} onClick={() => by(-1)}>
            <Icon path="M5 12h14" size={20} strokeWidth={2.4} />
          </button>
        </div>
        <span className={styles.note}>{t.mapNote}</span>
        {data ? null : <div className={styles.wait}>{failed ? <LoadFailed onRetry={again} /> : <p role="status">{messages.common.loading}</p>}</div>}
      </div>
      {words ? <p className={styles.words}>{words}</p> : null}
      {open ? <SpotCard items={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
