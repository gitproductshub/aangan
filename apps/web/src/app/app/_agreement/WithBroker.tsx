'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { useRefresh } from '../_admin/useRefresh';
import property from '../_property/Property.module.css';
import type { ListingFull } from '../_property/property-types';

/** Answer of GET /my-listings/:id/broker. */
interface Now {
  agreement: { id: string; name: string; state: 'PENDING' | 'COUNTER' | 'ACTIVE'; until: string } | null;
}

/** On the page of a property that is live: give it to a broker, or with whom it is now. */
export function WithBroker({ listing }: { listing: ListingFull }) {
  const t = usePreferences().messages.agreement;
  const [now, setNow] = useState<Now | null>(null);
  const load = useCallback(async () => {
    const res = await api<Now>(`/my-listings/${listing.id}/broker`);
    if (res.ok) setNow(res.data);
  }, [listing.id]);
  useRefresh(load);
  const a = now?.agreement;
  if (!now || (!a && listing.status !== 'LIVE')) return null;
  const d = a && dateText(a.until);
  return (
    <section className={`${property.card} ${property.part} ${property.showCard}`}>
      <h3 className={property.partTitle}>{a ? fill(a.state === 'ACTIVE' ? t.give.active : t.give.waits, { n: a.name }) : listing.purpose === 'RENT' ? t.give.titleRent : t.give.title}</h3>
      <p className={property.nowText}>{d ? fill(a.state === 'ACTIVE' ? t.runsTo : t.answerBy, { d }) : t.give.sub}</p>
      <div className={property.acts}>
        <Link href={a ? `/app/agreements/${a.id}` : `/app/with-broker/${listing.id}`} className={`${property.act} ${property.first}`}>
          {a ? t.give.open : t.give.button}
          <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
        </Link>
      </div>
    </section>
  );
}
