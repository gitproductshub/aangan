'use client';

import { cleanNumberInput } from '@aangan/validation';
import { type ReactNode, useEffect, useState } from 'react';
import { TextField } from '../../../components/TextField';
import styles from './Property.module.css';

/** `bare`: the heading of the card asks the question already, so the label is only for a screen reader. */
interface Named {
  label: string;
  bare?: boolean;
}
interface Option<T> {
  value: T;
  label: string;
}

/** Tap to choose, tap again to take it away: big enough for a thumb. `big`: the wide buttons of farm land (P5 Kisan Mode). */
export function Pick<T extends string | number | boolean>({ options, value, onChange, ...box }: Named & { big?: boolean; options: readonly Option<T>[]; value: T | null; onChange: (value: T | null) => void }) {
  return (
    <PickBox {...box}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} className={styles.pick} onClick={() => onChange(o.value === value ? null : o.value)}>
          {o.label}
        </button>
      ))}
    </PickBox>
  );
}
/** Tap as many as are true. */
export function PickMany<T extends string>({ options, value, onChange, ...box }: Named & { hint?: string; big?: boolean; options: readonly Option<T>[]; value: readonly T[]; onChange: (value: T[]) => void }) {
  return (
    <PickBox {...box}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value.includes(o.value)} className={styles.pick} onClick={() => onChange(options.map((x) => x.value).filter((x) => (x === o.value) !== value.includes(x)))}>
          {o.label}
        </button>
      ))}
    </PickBox>
  );
}
function PickBox({ label, bare, hint, big, children }: Named & { hint?: string; big?: boolean; children: ReactNode }) {
  return (
    <div>
      {bare ? null : <p className={styles.pickLabel}>{label}</p>}
      {hint ? <p className={styles.hint}>{hint}</p> : null}
      <div role="group" aria-label={label} className={big ? `${styles.picks} ${styles.bigPicks}` : styles.picks}>
        {children}
      </div>
    </div>
  );
}

/** A small number is tapped (floors, parking); "Higher" opens a box for the rare big one. */
export function CountPick({ label, bare, from, to, names = {}, more, moreLabel, value, error, onChange }: Named & { from: number; to: number; names?: Record<number, string>; more: string; moreLabel: string; value: number | null; error?: string; onChange: (value: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const typed = open || (value !== null && (value < from || value > to));
  return (
    <PickBox label={label} bare={bare}>
      {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={!typed && n === value}
          className={styles.pick}
          onClick={() => {
            setOpen(false);
            onChange(!typed && n === value ? null : n);
          }}
        >
          {names[n] ?? n}
        </button>
      ))}
      <button
        type="button"
        aria-pressed={typed}
        className={styles.pick}
        onClick={() => {
          setOpen(!typed);
          onChange(null);
        }}
      >
        {more}
      </button>
      {typed ? (
        <div className={styles.typed}>
          <NumberField label={moreLabel} digits={2} value={value} onChange={onChange} error={error} />
        </div>
      ) : null}
    </PickBox>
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
  bare,
}: Named & {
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
      className={bare ? styles.bare : undefined}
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
