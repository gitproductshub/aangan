import styles from './OptionGroup.module.css';

export interface Option<T extends string> {
  value: T;
  label: string;
}

/** Pick one of a few options (e.g. theme, text size). `compact`: the small tabs on top of a card on a computer. */
export function OptionGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  compact,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={compact ? `${styles.group} ${styles.compact}` : styles.group}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} className={styles.option} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
