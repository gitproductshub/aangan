'use client';

import { usePreferences } from '../../../components/PreferencesProvider';
import { PropertyTile } from '../../../components/property/PropertyTile';
import { headOf } from '../_property/property-types';
import type { OpenLine } from './find-types';
import { Heart } from './Heart';

/** One property somebody may want: the card of the website, and the heart that saves it without opening it. */
export function FoundCard({ listing: l }: { listing: OpenLine }) {
  const { messages, locale } = usePreferences();
  return (
    <li>
      <PropertyTile line={l} href={`/app/find/${l.id}`} pill={l.mine ? messages.find.mine : undefined} corner={l.mine ? null : <Heart id={l.id} saved={l.saved} name={headOf(l, messages, locale)} />} />
    </li>
  );
}
