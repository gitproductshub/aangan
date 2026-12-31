'use client';

import { EVENT_KINDS, type EventKind, PAGE_SIZE } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { Tiles } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { EVENT_ICON, EventTile } from './EventTile';
import { Pager } from './Pager';
import styles from './Site.module.css';
import { eventsAsk, eventsPath, type SitePage } from './site-links';
import type { SiteEvents } from './site-types';
import town from './Town.module.css';
import { useAnswer } from './useAnswer';

/** "Events" (P1 "Event aur expo management", "seminar events"; Phase 10.13): what comes next, the first one first. */
export function EventsScreen({ kind, at, initial }: { kind: EventKind | undefined; at: SitePage; initial: SiteEvents | null }) {
  const { site, common } = usePreferences().messages;
  const t = site.program;
  const router = useRouter();
  const { data, failed, again } = useAnswer(initial, eventsAsk(kind, at));
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const page = Math.min(at.page ?? 1, pages);
  const [first, last] = [data?.items[0], data?.items.at(-1)];
  return (
    <div className={`${styles.wrap} ${styles.page}`}>
      <section className={styles.dir} aria-labelledby="events">
        <div className={styles.dirHead}>
          <span className={styles.dirMark}>
            <Icon path={EVENT_ICON} size={28} strokeWidth={1.9} />
          </span>
          <div>
            <h1 id="events">{t.title}</h1>
            <p>{t.sub}</p>
          </div>
        </div>
        <div role="group" aria-label={t.title} className={town.types}>
          {[undefined, ...EVENT_KINDS].map((one) => (
            <button key={one ?? 'all'} type="button" aria-pressed={kind === one} onClick={() => router.replace(eventsPath(one), { scroll: false })}>
              {one ? t.kinds[one] : t.all}
            </button>
          ))}
        </div>
      </section>
      <div className={styles.dirList}>
        {!data ? (
          failed ? (
            <LoadFailed onRetry={again} />
          ) : (
            <SkeletonList rows={4} label={common.loading} />
          )
        ) : data.items.length ? (
          <Tiles>
            {data.items.map((event) => (
              <li key={event.id}>
                <EventTile event={event} />
              </li>
            ))}
          </Tiles>
        ) : (
          <EmptyState title={t.none} sub={t.noneSub} />
        )}
        {pages > 1 ? (
          <Pager
            page={page}
            pages={pages}
            before={page > 1 && first ? eventsPath(kind, page > 2 ? { page: page - 1, before: first.id } : {}) : null}
            after={page < pages && last ? eventsPath(kind, { page: page + 1, after: last.id }) : null}
          />
        ) : null}
      </div>
    </div>
  );
}
