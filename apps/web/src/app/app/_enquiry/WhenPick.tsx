'use client';

import { VISIT_HOURS, visitAt } from '@aangan/validation';
import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { addDays, dayDate, indiaTime, todayDay, weekdayName } from '../../../lib/date';
import styles from './Enquiry.module.css';

/** A day and a full hour: two taps, nothing to type. `ok`: which times can be chosen; `start`: the hour that is chosen with the day. */
export function WhenPick({ days: many, ok, start = null, onChange }: { /** So many days to swipe. */ days: number; ok: (at: string) => boolean; start?: number | null; onChange: (at: string | null) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.enquiry.visit;
  const hoursOf = (day: string) => VISIT_HOURS.filter((h) => ok(visitAt(day, h)));
  const [days] = useState(() => Array.from({ length: many }, (_, i) => addDays(todayDay(), i)).filter((d) => hoursOf(d).length > 0));
  const [day, setDay] = useState(start === null ? (days[0] ?? todayDay()) : null);
  const [hour, setHour] = useState<number | null>(null);
  const choose = (d: string, h: number | null) => {
    const there = h !== null && hoursOf(d).includes(h) ? h : null;
    setDay(d);
    setHour(there);
    onChange(there === null ? null : visitAt(d, there));
  };
  return (
    <>
      <p className={styles.askName}>{t.day}</p>
      <div role="group" aria-label={t.day} className={styles.days}>
        {days.map((d) => (
          <button key={d} type="button" className={styles.day} aria-pressed={d === day} aria-label={`${weekdayName(d, locale, 'long')} ${dayDate(d)}`} onClick={() => choose(d, hour ?? start)}>
            <small>{weekdayName(d, locale, 'short')}</small>
            <b>{dayDate(d).slice(0, 5)}</b>
          </button>
        ))}
      </div>
      {day ? (
        <>
          <p className={styles.askName}>{t.hour}</p>
          <div role="group" aria-label={t.hour} className={styles.hours}>
            {hoursOf(day).map((h) => (
              <button key={h} type="button" className={styles.hour} aria-pressed={h === hour} onClick={() => choose(day, h)}>
                {indiaTime(visitAt(day, h)).time}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
