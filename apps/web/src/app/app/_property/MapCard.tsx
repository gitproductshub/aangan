'use client';

import type { Pin } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { DialogFrame } from '../_admin/DialogFrame';
import dialog from '../Settings.module.css';
import { MapView, type View } from './MapView';
import styles from './Media.module.css';

const JUNAGADH: View = { lat: 21.5222, lng: 70.4579, zoom: 13 };
const GUJARAT: View = { lat: 22.6, lng: 71.4, zoom: 7 };
/** From here on one sees the roads; a pin set from further away stands anywhere. */
const ROADS = 15;
const TARGET = 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM12 3v3M12 18v3M3 12h3M18 12h3';

/** "Where exactly?": the map is moved until the pin stands on the property. */
export function MapCard({ pin, city, onSave, onClose }: { pin: Pin | null; /** English name of the city. */ city: string | null; onSave: (pin: Pin) => void; onClose: () => void }) {
  const { messages } = usePreferences();
  const t = messages.property.map;
  const [view, setView] = useState<View>(() => (pin ? { ...pin, zoom: 17 } : city === 'Junagadh' ? JUNAGADH : GUJARAT));
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const near = view.zoom >= ROADS;
  const here = () => {
    setError(null);
    setAsking(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setAsking(false);
        setView({ lat: coords.latitude, lng: coords.longitude, zoom: 18 });
      },
      () => {
        setAsking(false);
        setError(t.noPlace);
      },
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  };
  return (
    <DialogFrame title={t.card} wide="text" busy={false} error={error} onClose={onClose}>
      <p className={styles.mapHint} role="status">
        {near ? t.hint : t.closer}
      </p>
      <MapView view={view} label={t.title} onMove={setView} />
      <button type="button" data-first className={styles.here} disabled={asking} aria-busy={asking} onClick={here}>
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
