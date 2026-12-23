'use client';

import { useState } from 'react';
import { isSuspendDays } from '@aangan/validation';
import { Chip } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import styles from './Admin.module.css';
import { days as daysText } from './member-types';

const CHOICES = [3, 7, 15, 30];
const DAY_MS = 24 * 60 * 60 * 1000;

/** For how long an account is suspended (owner, 23/12/2026): some days, any other number, or until Super Admin opens it. */
export function SuspendDays({ value, onChange }: { value: number | 'open' | undefined; onChange: (value: number | 'open' | undefined) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  // The text of "Other days", or null while its field is closed.
  const [other, setOther] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const pick = (v: number | 'open') => {
    setOther(null);
    onChange(v);
  };
  const type = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 3);
    setOther(digits);
    onChange(isSuspendDays(Number(digits)) ? Number(digits) : undefined);
  };
  return (
    <div className={styles.daysBox}>
      <p className={styles.daysLabel}>{t.howLong}</p>
      <div role="group" aria-label={t.howLong} className={styles.dayChips}>
        {CHOICES.map((n, i) => (
          <Chip key={n} className={styles.dayChip} data-first={i === 0 || undefined} selected={other === null && value === n} onClick={() => pick(n)}>
            {daysText(n, locale)}
          </Chip>
        ))}
        <Chip className={`${styles.dayChip} ${styles.dayWide}`} selected={other !== null} onClick={() => other === null && type('')}>
          {t.otherDays}
        </Chip>
        <Chip className={`${styles.dayChip} ${styles.dayWide}`} selected={value === 'open'} onClick={() => pick('open')}>
          {t.untilOpen}
        </Chip>
      </div>
      {other !== null ? (
        <TextField
          label={t.daysLabel}
          value={other}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          onChange={(e) => type(e.target.value)}
          onBlur={() => setTouched(true)}
          error={touched && other !== '' && value === undefined ? t.daysHint : undefined}
        />
      ) : null}
      {value === undefined ? null : (
        <p className={styles.daysUntil} aria-live="polite">
          {value === 'open' ? t.openSelf : fill(t.opensOn, { d: dateText(new Date(Date.now() + value * DAY_MS).toISOString()) })}
        </p>
      )}
    </div>
  );
}
