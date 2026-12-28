'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { PropertyTile, Tiles } from '../../../components/property/PropertyTile';
import { useMessages } from '../../../components/PreferencesProvider';
import { AdBanner } from './AdBanner';
import { SearchBox } from './SearchBox';
import styles from './Site.module.css';
import type { SiteHome } from './site-types';
import { useAnswer } from './useAnswer';

/** Start page of the website: the ad banner, the search box and the newest properties. Without a property the last part is not there. */
export function HomeScreen({ initial }: { initial: SiteHome | null }) {
  const t = useMessages().site;
  const { data: home } = useAnswer(initial, '/site/home');
  return (
    <div className={`${styles.wrap} ${styles.homePage}`}>
      <AdBanner ads={home?.ads ?? []} />
      <SearchBox types={home?.types ?? []} />
      {home?.newest.length ? (
        <section aria-labelledby="newest">
          <div className={styles.listHead}>
            <h2 id="newest">{t.newest}</h2>
            <Link href="/properties">{t.seeAll}</Link>
          </div>
          <Tiles>
            {home.newest.map((line, i) => (
              <li key={line.id}>
                <PropertyTile line={line} href={`/property/${line.id}`} eager={i === 0} />
              </li>
            ))}
          </Tiles>
          <Link href="/properties" className={styles.more}>
            {t.viewMore}
            <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
          </Link>
        </section>
      ) : null}
    </div>
  );
}
