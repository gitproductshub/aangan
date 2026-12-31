'use client';

import Link from 'next/link';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { Photo } from '../../../components/property/Photo';
import { SkeletonList } from '../../../components/Skeleton';
import { eventDays, eventHours } from '../../../lib/event-when';
import { nameIn } from '../../app/_property/property-types';
import styles from './Event.module.css';
import { EVENT_ICON, useWhere } from './EventTile';
import property from './Property.module.css';
import site from './Site.module.css';
import type { EventFull } from './site-types';
import { useAnswer } from './useAnswer';

/** It is over for a while, or it was taken away. */
export function EventGone() {
  const t = usePreferences().messages.site.program;
  return (
    <div className={`${site.wrap} ${site.page}`}>
      <h1 className="visually-hidden">{t.gone}</h1>
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href="/events" className={site.soonGo}>
            {t.back}
          </Link>
        }
      />
    </div>
  );
}

/** One offer, expo or seminar (Phase 10.13): what it is about, and beside it when, where and who holds it. */
export function EventScreen({ id, initial }: { id: string; initial: EventFull | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.site.program;
  const where = useWhere();
  const { data: event, failed, gone, again } = useAnswer(initial, `/site/events/${id}`);
  if (gone) return <EventGone />;
  if (!event) return <div className={`${site.wrap} ${site.page}`}>{failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={5} label={messages.common.loading} />}</div>;
  const icon = <Icon path={EVENT_ICON} size={48} strokeWidth={1.4} />;
  const { link } = event;
  const go = (
    <>
      {t.link}
      <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
    </>
  );
  return (
    <div className={`${site.wrap} ${property.page}`}>
      <Link href="/events" className={property.back} prefetch={false}>
        <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
        {t.back}
      </Link>
      <div className={styles.columns}>
        <article className={styles.card}>
          <div className={event.photo ? styles.photo : `${styles.photo} ${styles.none}`}>{event.photo ? <Photo src={event.photo.big} first instead={icon} /> : icon}</div>
          <div className={styles.words}>
            <Badge tone="info">{t.kinds[event.kind]}</Badge>
            <h1>{nameIn(event.title, locale)}</h1>
            <p>{nameIn(event.about, locale)}</p>
          </div>
        </article>
        <aside className={`${styles.card} ${styles.side}`}>
          {/* Its link still opens for some weeks. */}
          {Date.parse(event.endsAt) < Date.now() ? <p className={styles.over}>{t.over}</p> : null}
          <dl>
            <div>
              <dt>{t.when}</dt>
              <dd>
                {eventDays(event)}
                {eventHours(event) ? <span>{eventHours(event)}</span> : null}
              </dd>
            </div>
            <div>
              <dt>{t.where}</dt>
              <dd>{where(event)}</dd>
            </div>
            {event.by ? (
              <div>
                <dt>{t.by}</dt>
                <dd>{event.by}</dd>
              </div>
            ) : null}
          </dl>
          {link === null ? null : link.startsWith('/') ? (
            <Link href={link} prefetch={false} className={styles.go}>
              {go}
            </Link>
          ) : (
            <a href={link} target="_blank" rel="noopener noreferrer" className={styles.go}>
              {go}
            </a>
          )}
        </aside>
      </div>
    </div>
  );
}
