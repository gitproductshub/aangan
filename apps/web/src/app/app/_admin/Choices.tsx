'use client';

import styles from './Policy.module.css';

/** Pick one of a few ways to go on, each with a line that says what it does. `value` null = nothing picked yet. */
export function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: { value: T; title: string; sub: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={styles.choices}>
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} data-first={value === null && i === 0 ? '' : undefined} className={styles.choice} onClick={() => onChange(o.value)}>
          <span className={styles.dot} />
          <span className={styles.rowText}>
            <span className={styles.choiceTitle}>{o.title}</span>
            <span className={styles.choiceSub}>{o.sub}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
