'use client';

import Link from 'next/link';
import { directoryPath } from '../../app/(site)/_site/site-links';
import { useAnswer } from '../../app/(site)/_site/useAnswer';
import { type Names, nameIn } from '../../app/app/_property/property-types';
import { fill } from '../../i18n/config';
import { BrokerFace } from '../broker/BrokerFace';
import { Icon, ICON } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import styles from './NearServices.module.css';
import type { ShopCard } from './shop-look';
import { ShopMarks } from './ShopMarks';

interface Near {
  city: (Names & { id: string }) | null;
  items: ShopCard[];
  setup: boolean;
}
const HOME = 'M4 11l8-7l8 7v9H4zM9.500 20v-6h5v6';

/** "Aapki najdiki service" (P6 Jodne wala; Phase 8.6): on the page of a property the shops of its place, for a home interior, electrician, painter, furniture. Where there is none it says nothing. */
export function NearServices({ listingId, shopHref, setupHref }: { listingId: string; shopHref: (id: string) => string; /** Home Setup Package; null = not for this role. */ setupHref: ((city: string) => string) | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.site.vendors;
  const { data } = useAnswer<Near>(null, `/site/properties/${listingId}/services`);
  if (!data?.city || data.items.length === 0) return null;
  const { city, items, setup } = data;
  return (
    <section className={styles.near} aria-labelledby="near-services">
      <header>
        <h2 id="near-services">{t.near}</h2>
        <Link href={directoryPath('vendors', {}, { city: city.id })} prefetch={false}>
          {fill(t.nearAll, { c: nameIn(city, locale) })}
        </Link>
      </header>
      <ul>
        {items.map((s) => (
          <li key={s.id}>
            <Link href={shopHref(s.id)} prefetch={false}>
              <BrokerFace name={s.name} photo={s.photo} />
              <span className={styles.text}>
                <b>{s.name}</b>
                <span>{s.categories.map((c) => nameIn(c, locale)).join(' · ')}</span>
                <ShopMarks featured={s.featured} verified={s.verified} rating={s.rating} />
              </span>
              <span className={styles.go} aria-hidden="true">
                <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {setup && setupHref ? (
        <Link href={setupHref(city.id)} prefetch={false} className={styles.setup}>
          <span className={styles.mark}>
            <Icon path={HOME} size={22} strokeWidth={1.8} />
          </span>
          <span className={styles.text}>
            <b>{messages.homeSetup.title}</b>
            <span>{messages.homeSetup.sub}</span>
          </span>
          <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
        </Link>
      ) : null}
    </section>
  );
}
