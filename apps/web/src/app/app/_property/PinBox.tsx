'use client';

import type { Pin } from '@aangan/validation';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PIN } from '../_admin/MemberRows';
import styles from './Media.module.css';
import property from './Property.module.css';
import { useMap } from './useMap';

// The map comes only when it is looked at.
const MapView = dynamic(() => import('./MapView').then((m) => m.MapView), { ssr: false });
const MapCard = dynamic(() => import('./MapCard').then((m) => m.MapCard), { ssr: false });

/** The place on a small map that does not move. */
export function PinMap({ pin }: { pin: Pin }) {
  const { look, broken } = useMap();
  return <MapView look={look} view={{ ...pin, zoom: 16 }} label={usePreferences().messages.property.map.title} still onBroken={broken} />;
}

/** "On the map" in the step Place: not needed, set and changed in a card. */
export function PinBox({ pin, city, help, onChange }: { pin: Pin | null; city: string | null; /** Instead of "only you and Aangan see it". */ help?: string; onChange: (pin: Pin | null) => void }) {
  const t = usePreferences().messages.property.map;
  const [open, setOpen] = useState(false);
  return (
    <div>
      <p className={property.hint}>{help ?? t.help}</p>
      {pin ? (
        <>
          <PinMap pin={pin} />
          <div className={styles.pinActs}>
            <button type="button" className={styles.setPin} onClick={() => setOpen(true)}>
              {t.change}
            </button>
            <button type="button" className={`${styles.setPin} ${styles.off}`} onClick={() => onChange(null)}>
              {t.remove}
            </button>
          </div>
        </>
      ) : (
        <button type="button" className={styles.setPin} onClick={() => setOpen(true)}>
          <Icon path={PIN} size={19} strokeWidth={1.9} />
          {t.add}
        </button>
      )}
      {open ? (
        <MapCard
          pin={pin}
          city={city}
          onSave={(next) => {
            setOpen(false);
            onChange(next);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
