import type { EventKind } from '@aangan/validation';
import { dayDate, indiaTime } from './date';

export interface EventTimes {
  kind: EventKind;
  startsAt: string;
  endsAt: string;
}
/** The days of an event: "05/01/2027" or "05/01/2027 – 07/01/2027". */
export function eventDays({ startsAt, endsAt }: Pick<EventTimes, 'startsAt' | 'endsAt'>): string {
  const [first, last] = [dayDate(indiaTime(startsAt).day), dayDate(indiaTime(endsAt).day)];
  return first === last ? first : `${first} – ${last}`;
}
/** From when until when on such a day; an offer counts the whole day. */
export const eventHours = ({ kind, startsAt, endsAt }: EventTimes): string | null => (kind === 'OFFER' ? null : `${indiaTime(startsAt).time} – ${indiaTime(endsAt).time}`);
export const eventWhen = (event: EventTimes): string => [eventDays(event), eventHours(event)].filter(Boolean).join(', ');
