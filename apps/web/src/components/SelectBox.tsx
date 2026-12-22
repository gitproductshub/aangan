import { FieldBox } from './FieldBox';
import { Icon, ICON } from './icons';
import styles from './SelectBox.module.css';

/** A small dropdown that looks like a button ("Status: All", "20 per page"). The phone's own picker opens on a tap. */
export function SelectBox({
  label,
  text,
  icon,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  /** What the closed button says. */
  text: string;
  icon?: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <FieldBox className={[styles.box, className].filter(Boolean).join(' ')}>
      {icon ? <Icon path={icon} size={16} /> : null}
      <span className={styles.text} aria-hidden="true">
        {text}
      </span>
      <Icon path={ICON.chevronDown} size={16} />
      <select aria-label={label} className={styles.select} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldBox>
  );
}
