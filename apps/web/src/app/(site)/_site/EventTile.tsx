'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { Photo } from '../../../components/property/Photo';
import tile from '../../../components/property/Tile.module.css';
import { eventDays, eventHours } from '../../../lib/event-when';
import { ADD_ICON } from '../../../lib/panel-nav';
import { nameIn } from '../../app/_property/property-types';
import styles from './Event.module.css';
import type { EventLine } from './site-types';

const PIN = 'M12 21s7-5.700 7-11a7 7 0 0 0-14 0c0 5.300 7 11 7 11zM12 12.500a2.500 2.500 0 1 0 0-5a2.500 2.500 0 0 0 0 5z';
export const EVENT_ICON = ADD_ICON.visit;

/** Where it is: the address and the city, or everywhere. */
export function useWhere(): (event: EventLine) => string {
  const { messages, locale } = usePreferences();
  return ({ city, place }) => [place, city && nameIn(city, locale)].filter(Boolean).join(', ') || messages.site.program.everywhere;
}

/** When and where, one line each with its small picture. */
function EventFacts({ event }: { event: EventLine }) {
  const where = useWhere();
  return (
    <span className={styles.facts}>
      <span>
        <Icon path={EVENT_ICON} size={17} />
        <span>
          <b>{eventDays(event)}</b>
          {eventHours(event) ? <span className={styles.hours}>{eventHours(event)}</span> : null}
        </span>
      </span>
      <span>
        <Icon path={PIN} size={17} />
        <span>{where(event)}</span>
      </span>
    </span>
  );
}

/** The short card of an offer, an expo or a seminar: the card of the website, with its day and place instead of a price (Phase 10.13). */
export function EventTile({ event }: { event: EventLine }) {
  const { messages, locale } = usePreferences();
  const { site: t } = messages;
  const icon = <Icon path={EVENT_ICON} size={44} strokeWidth={1.4} />;
  return (
    <Link href={`/events/${event.id}`} className={tile.card} prefetch={false}>
      <span className={tile.picture}>
        {event.photo ? <Photo src={event.photo.small} instead={icon} /> : icon}
        <span className={tile.badge}>{t.program.kinds[event.kind]}</span>
      </span>
      <span className={tile.cardBody}>
        <span className={styles.title}>{nameIn(event.title, locale)}</span>
        <EventFacts event={event} />
        <span className={tile.cardLine} />
        <span className={tile.view}>
          <span>{t.program.more}</span>
          <span className={tile.round}>
            <Icon path={ICON.chevronRight} size={14} strokeWidth={2.6} />
          </span>
        </span>
      </span>
    </Link>
  );
}
