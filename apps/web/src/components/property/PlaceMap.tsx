'use client';

import type { Pin } from '@aangan/validation';
import dynamic from 'next/dynamic';
import { MapOnTap } from '../../app/app/_property/MapOnTap';
import { useMap } from '../../app/app/_property/useMap';
import { Icon, ICON } from '../icons';
import { usePreferences } from '../PreferencesProvider';

// The map comes only when it is looked at.
const MapView = dynamic(() => import('../../app/app/_property/MapView').then((m) => m.MapView), { ssr: false });

/** Exactly where a project (Phase 7.3) or a shop (Phase 8.3) is, which want to be found; and the way there in Google Maps. */
export function PlaceMap({ pin, panel, label, className }: { pin: Pin; panel: boolean; label: string; className?: string }) {
  const { messages } = usePreferences();
  return (
    <div className={className}>
      <MapOnTap>
        <Still pin={pin} panel={panel} label={label} />
      </MapOnTap>
      <a href={`https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`} target="_blank" rel="noreferrer">
        {messages.property.map.google}
        <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
      </a>
    </div>
  );
}
function Still({ pin, panel, label }: { pin: Pin; panel: boolean; label: string }) {
  const { look, broken } = useMap(undefined, panel ? '/map/look' : '/site/map-look');
  return <MapView look={look} view={{ ...pin, zoom: 16 }} label={label} still onBroken={broken} />;
}
