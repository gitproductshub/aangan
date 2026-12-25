'use client';

import { cleanNumberInput } from '@aangan/validation';
import { type ReactNode, useEffect, useState } from 'react';
import { TextField } from '../../../components/TextField';
import styles from './Property.module.css';

/** Tap to choose, tap again to take it away: big enough for a thumb. `big`: the wide buttons of farm land (P5 Kisan Mode). */
export function Pick<T extends string | number | boolean>({ label, options, value, onChange, big }: { label: string; big?: boolean; options: readonly { value: T; label: string }[]; value: T | null; onChange: (value: T | null) => void }) {
  return (
    <PickBox label={label} big={big}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} className={styles.pick} onClick={() => onChange(o.value === value ? null : o.value)}>
          {o.label}
        </button>
      ))}
    </PickBox>
  );
}
/** Tap as many as are true. */
export function PickMany<T extends string>({ label, hint, options, value, onChange, big }: { label: string; hint?: string; big?: boolean; options: readonly { value: T; label: string }[]; value: readonly T[]; onChange: (value: T[]) => void }) {
  return (
    <PickBox label={label} hint={hint} big={big}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value.includes(o.value)} className={styles.pick} onClick={() => onChange(options.map((x) => x.value).filter((x) => (x === o.value) !== value.includes(x)))}>
          {o.label}
        </button>
      ))}
    </PickBox>
  );
}
function PickBox({ label, hint, big, children }: { label: string; hint?: string; big?: boolean; children: ReactNode }) {
  return (
    <div>
      <p className={styles.pickLabel}>{label}</p>
      {hint ? <p className={styles.hint}>{hint}</p> : null}
      <div role="group" aria-label={label} className={big ? `${styles.picks} ${styles.bigPicks}` : styles.picks}>
        {children}
      </div>
    </div>
  );
}

/** Only digits can be typed. An empty box = no answer. */
export function NumberField({
  label,
  value,
  onChange,
  decimals = false,
  digits,
  help,
  error,
  prefix,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  decimals?: boolean;
  /** At most so many digits before the dot. */
  digits: number;
  help?: string;
  /** Shown after leaving the box. */
  error?: string;
  prefix?: string;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [left, setLeft] = useState(false);
  // Changed from outside (another kind of property): the box follows; "2." while typing 2.5 stays.
  useEffect(() => {
    setText((now) => ((now === '' ? null : Number(now)) === value ? now : value === null ? '' : String(value)));
  }, [value]);
  return (
    <TextField
      label={label}
      prefix={prefix}
      value={text}
      inputMode={decimals ? 'decimal' : 'numeric'}
      autoComplete="off"
      help={help}
      error={left ? error : undefined}
      onBlur={() => setLeft(true)}
      onChange={(e) => {
        const next = cleanNumberInput(e.target.value, decimals);
        if ((next.split('.')[0] ?? '').length > digits) return;
        setText(next);
        onChange(next === '' ? null : Number(next));
      }}
    />
  );
}
