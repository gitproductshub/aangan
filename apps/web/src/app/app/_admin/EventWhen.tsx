'use client';

import { useState } from 'react';
import type { EventKind } from '@aangan/validation';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { minuteText, typeDay } from '../../../lib/date';
import { type EventTime, isRightDay, wrongTime } from './event-types';
import styles from './Events.module.css';

const HALF_HOURS = Array.from({ length: 48 }, (_, i) => i * 30);

/** The days of an event and, when it is no offer, its hours: the same four fields for Super Admin and for a member who asks for one. */
export function EventWhen({ kind, time, star, onTime }: { /** The days are needed: red stars. */ star?: boolean; kind: EventKind; time: EventTime; onTime: (time: EventTime) => void }) {
  const t = usePreferences().messages.events;
  const [left, setLeft] = useState<Partial<Record<'first' | 'last', true>>>({});
  const wrong = wrongTime(kind, time);
  const day = (which: 'first' | 'last') => {
    const text = time[which];
    const said = left[which] || text.length === 10;
    const order = which === 'last' && wrong === 'order' && (kind === 'OFFER' || said);
    return (
      <TextField
        star={star}
        label={which === 'first' ? t.firstDay : t.lastDay}
        placeholder="DD/MM/YYYY"
        value={text}
        inputMode="numeric"
        autoComplete="off"
        onChange={(e) => onTime({ ...time, [which]: typeDay(e.target.value) })}
        onBlur={() => setLeft({ ...left, [which]: true })}
        help={which === 'last' ? t.dayHelp : undefined}
        error={said && text !== '' && !isRightDay(text) ? t.dayWrong : order ? t.lastWrong : undefined}
      />
    );
  };
  const hour = (which: 'from' | 'until') => (
    <div>
      <p className={styles.label}>{which === 'from' ? t.startsAt : t.endsAt}</p>
      <SelectBox className={styles.select} label={which === 'from' ? t.startsAt : t.endsAt} text={minuteText(time[which])} value={String(time[which])} options={[...new Set([...HALF_HOURS, time[which]])].sort((a, c) => a - c).map((m) => ({ value: String(m), label: minuteText(m) }))} onChange={(m) => onTime({ ...time, [which]: Number(m) })} />
    </div>
  );
  return (
    <>
      {day('first')}
      {day('last')}
      {kind === 'OFFER' ? null : (
        <>
          {hour('from')}
          {hour('until')}
        </>
      )}
    </>
  );
}
