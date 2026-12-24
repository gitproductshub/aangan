import styles from './OptionGroup.module.css';

export interface Option<T extends string> {
  value: T;
  label: string;
}

/**
 * Pick one of a few options (e.g. theme, text size). `look`: the small tabs on top of a card on a
 * computer, or the tabs of a list on a phone (design-reference/superadmin-control).
 */
export function OptionGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  look,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  look?: 'compact' | 'tabs';
}) {
  return (
    <div role="group" aria-label={label} className={look ? `${styles.group} ${styles[look]}` : styles.group}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} className={styles.option} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
