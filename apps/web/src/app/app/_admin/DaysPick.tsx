'use client';

import { useState } from 'react';
import { isDemoDays } from '@aangan/validation';
import { Chip } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import styles from './Admin.module.css';
import { days as daysText } from './member-types';

/** The demo days of the PDF (P1 Demo: 3 / 7 / 10 / 15 / 30 or any other number). */
export const DAY_CHOICES = [3, 7, 10, 15, 30];

/** How many days: one tap, or any number from 1 to 365. `undefined` = nothing chosen, or a wrong number. */
export function DaysPick({ label, choices = DAY_CHOICES, value, onChange }: { label: string; choices?: number[]; value: number | undefined; onChange: (value: number | undefined) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  // The text of "Other days", or null while its field is closed.
  const [other, setOther] = useState<string | null>(value === undefined || choices.includes(value) ? null : String(value));
  const [touched, setTouched] = useState(false);
  const type = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 3);
    setOther(digits);
    onChange(isDemoDays(Number(digits)) ? Number(digits) : undefined);
  };
  return (
    <div className={styles.daysBox}>
      <p className={styles.daysLabel}>{label}</p>
      <div role="group" aria-label={label} className={`${styles.dayChips} ${styles.dayThree}`}>
        {choices.map((n) => (
          <Chip
            key={n}
            className={styles.dayChip}
            selected={other === null && value === n}
            onClick={() => {
              setOther(null);
              onChange(n);
            }}
          >
            {daysText(n, locale)}
          </Chip>
        ))}
        <Chip className={styles.dayChip} selected={other !== null} onClick={() => other === null && type('')}>
          {t.otherDays}
        </Chip>
      </div>
      {other !== null ? (
        <TextField
          label={t.daysLabel}
          value={other}
          inputMode="numeric"
          autoComplete="off"
          autoFocus={other === ''}
          onChange={(e) => type(e.target.value)}
          onBlur={() => setTouched(true)}
          error={touched && other !== '' && value === undefined ? t.daysHint : undefined}
        />
      ) : null}
    </div>
  );
}
