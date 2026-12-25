'use client';

import type { Pin } from '@aangan/validation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { DialogFrame } from '../_admin/DialogFrame';
import dialog from '../Settings.module.css';
import { MapSearch } from './MapSearch';
import { MapView, type View } from './MapView';
import styles from './Media.module.css';
import { JUNAGADH, useMap } from './useMap';
import { useWhereIAm } from './useWhereIAm';

const GUJARAT: View = { lat: 22.6, lng: 71.4, zoom: 7 };
/** From here on one sees the roads; a pin set from further away stands anywhere. */
const ROADS = 15;
/** Worse than this, the place of the phone is only a hint. */
const ROUGH_M = 100;
const TARGET = 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM12 3v3M12 18v3M3 12h3M18 12h3';
/** A whole circle of so many metres on the screen. */
const zoomFor = (metres: number) => (metres <= 60 ? 18 : metres <= 250 ? 16 : metres <= 1000 ? 14 : 12);
const about = (metres: number) => new Intl.NumberFormat('en-IN').format(metres < 20 ? metres : metres < 100 ? Math.round(metres / 5) * 5 : Math.round(metres / 50) * 50);

/** "Where exactly?": found by its road, by where the phone is, or by hand; then the map is moved until the pin stands on the property. */
export function MapCard({ pin, city, onSave, onClose }: { pin: Pin | null; /** English name of the city. */ city: string | null; onSave: (pin: Pin) => void; onClose: () => void }) {
  const { messages } = usePreferences();
  const t = messages.property.map;
  const [view, setView] = useState<View>(() => (pin ? { ...pin, zoom: 17 } : city === 'Junagadh' ? JUNAGADH : GUJARAT));
  const { look, broken, search } = useMap();
  const me = useWhereIAm(({ lat, lng, metres }) => setView({ lat, lng, zoom: zoomFor(metres) }));
  const near = view.zoom >= ROADS;

  // A city we do not know the place of: the map goes there by itself, unless somebody was quicker.
  const touched = useRef(Boolean(pin) || !city || city === 'Junagadh');
  const ready = look !== null;
  useEffect(() => {
    if (!ready || touched.current || !city) return;
    touched.current = true;
    let late = false;
    const byHand = () => (late = true);
    window.addEventListener('pointerdown', byHand, { once: true });
    void search(`${city}, Gujarat`, GUJARAT, null).then((answer) => {
      window.removeEventListener('pointerdown', byHand);
      const [first] = 'places' in answer ? answer.places : [];
      if (first && !late) setView({ lat: first.lat, lng: first.lng, zoom: 13 });
    });
  }, [ready, city, search]);

  const said = me.asking
    ? t.asking
    : me.around
      ? fill(me.around.metres > ROUGH_M ? t.rough : t.right, { n: about(me.around.metres) })
      : near
        ? t.hint
        : t.closer;
  return (
    <DialogFrame title={t.card} wide="text" busy={false} error={me.problem ? (me.problem === 'denied' ? t.denied : t.noPlace) : null} onClose={onClose}>
      <p className={styles.mapHint} role="status" tabIndex={-1} data-first>
        {said}
      </p>
      <div className={styles.finder}>
        <MapSearch
          look={look}
          near={view}
          city={city}
          search={search}
          onPlace={({ lat, lng }) => {
            me.stop();
            setView({ lat, lng, zoom: 17 });
          }}
        />
        <MapView look={look} view={view} around={me.around} label={t.title} onMove={setView} onTouch={me.stop} onBroken={broken} />
      </div>
      <button type="button" className={styles.here} disabled={me.asking} aria-busy={me.asking} onClick={me.ask}>
        <Icon path={TARGET} size={18} />
        {t.mine}
      </button>
      <div className={dialog.actions}>
        <button type="button" className={dialog.cancel} onClick={onClose}>
          {messages.common.cancel}
        </button>
        <Button className={dialog.grow} disabled={!near} onClick={() => onSave({ lat: Math.round(view.lat * 1e6) / 1e6, lng: Math.round(view.lng * 1e6) / 1e6 })}>
          {t.save}
        </Button>
      </div>
    </DialogFrame>
  );
}
