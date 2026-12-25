'use client';

import { useState } from 'react';
import { isVisitTime, VISIT_HOURS, visitAt } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { addDays, dayDate, timeText, todayDay, weekdayName } from '../../../lib/date';
import { DialogFrame } from '../_admin/DialogFrame';
import { wrongText } from './enquiry-types';
import styles from './Enquiry.module.css';

/** Two weeks to tap; the server takes up to 30 days. */
const DAYS = 14;

/** A day and a full hour for a visit: two taps, nothing to type. */
export function VisitDialog({ id, title, onClose, onDone }: { id: string; title: string; onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.enquiry.visit;
  const hoursOf = (day: string) => VISIT_HOURS.filter((h) => isVisitTime(visitAt(day, h)));
  const [days] = useState(() => Array.from({ length: DAYS }, (_, i) => addDays(todayDay(), i)).filter((d) => hoursOf(d).length > 0));
  const [day, setDay] = useState(days[0] ?? todayDay());
  const [hour, setHour] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hours = hoursOf(day);
  const send = async () => {
    if (hour === null) return;
    setBusy(true);
    setError(null);
    const res = await api(`/enquiries/${id}/visit`, { method: 'POST', body: { at: visitAt(day, hour) } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(wrongText(res.error.code, messages.enquiry.wrong));
  };
  return (
    <DialogFrame title={title} busy={busy} error={error} onClose={onClose}>
      <p className={styles.askName}>{t.day}</p>
      <div role="group" aria-label={t.day} className={styles.days}>
        {days.map((d) => (
          <button
            key={d}
            type="button"
            className={styles.day}
            aria-pressed={d === day}
            aria-label={`${weekdayName(d, locale, 'long')} ${dayDate(d)}`}
            onClick={() => {
              setDay(d);
              if (hour !== null && !hoursOf(d).includes(hour)) setHour(null);
            }}
          >
            <small>{weekdayName(d, locale, 'short')}</small>
            <b>{dayDate(d).slice(0, 5)}</b>
          </button>
        ))}
      </div>
      <p className={styles.askName}>{t.hour}</p>
      <div role="group" aria-label={t.hour} className={styles.hours}>
        {hours.map((h) => (
          <button key={h} type="button" className={styles.hour} aria-pressed={h === hour} onClick={() => setHour(h)}>
            {timeText(`${day}T${String(h).padStart(2, '0')}:00:00`)}
          </button>
        ))}
      </div>
      <Button fullWidth disabled={busy || hour === null} aria-busy={busy} onClick={() => void send()}>
        {t.send}
      </Button>
    </DialogFrame>
  );
}
