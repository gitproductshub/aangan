'use client';

import Link from 'next/link';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { PropertyTile, Tiles } from '../../../components/property/PropertyTile';
import { useMessages } from '../../../components/PreferencesProvider';
import { ProjectTile } from '../../../components/project/ProjectTile';
import { AdBanner } from './AdBanner';
import { EventTile } from './EventTile';
import { SearchBox } from './SearchBox';
import styles from './Site.module.css';
import type { SiteHome } from './site-types';
import { useAnswer } from './useAnswer';

/** Start page of the website: the ad banner, the search box, what is Featured, the newest properties and the next events. A part without anything is not there. */
export function HomeScreen({ initial }: { initial: SiteHome | null }) {
  const t = useMessages().site;
  const { data: home } = useAnswer(initial, '/site/home');
  const mark = <Badge tone="info">{t.first[1]}</Badge>;
  return (
    <div className={`${styles.wrap} ${styles.homePage}`}>
      <AdBanner ads={home?.ads ?? []} />
      <SearchBox types={home?.types ?? []} />
      {home?.featured.length ? (
        <section aria-labelledby="featured">
          <div className={styles.listHead}>
            <h2 id="featured">{t.first[0]}</h2>
          </div>
          <Tiles>
            {home.featured.map(({ property, project }, i) => (
              <li key={property?.id ?? project?.id}>
                {property ? <PropertyTile line={property} href={`/property/${property.id}`} eager={i === 0} state={mark} /> : project ? <ProjectTile line={project} href={`/projects/${project.id}`} state={mark} /> : null}
              </li>
            ))}
          </Tiles>
        </section>
      ) : null}
      {home?.newest.length ? (
        <section aria-labelledby="newest">
          <div className={styles.listHead}>
            <h2 id="newest">{t.newest}</h2>
            <Link href="/properties">{t.seeAll}</Link>
          </div>
          <Tiles>
            {home.newest.map((line, i) => (
              <li key={line.id}>
                <PropertyTile line={line} href={`/property/${line.id}`} eager={i === 0 && !home.featured.length} />
              </li>
            ))}
          </Tiles>
          <Link href="/properties" className={styles.more}>
            {t.viewMore}
            <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
          </Link>
        </section>
      ) : null}
      {home?.events.length ? (
        <section aria-labelledby="events">
          <div className={styles.listHead}>
            <h2 id="events">{t.program.next}</h2>
            <Link href="/events" prefetch={false}>
              {t.seeAll}
            </Link>
          </div>
          <Tiles>
            {home.events.map((event) => (
              <li key={event.id}>
                <EventTile event={event} />
              </li>
            ))}
          </Tiles>
        </section>
      ) : null}
    </div>
  );
}
