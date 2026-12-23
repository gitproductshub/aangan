import styles from './Switch.module.css';

/** ON / OFF of one thing, with the word next to it. The whole line is the button (44px high to tap). */
export function Switch({ label, on, onText, offText, onChange }: { label: string; on: boolean; onText: string; offText: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={styles.line} onClick={() => onChange(!on)}>
      <span>{label}</span>
      <span className={styles.state} aria-hidden="true">
        {on ? onText : offText}
        <span className={styles.track} />
      </span>
    </button>
  );
}
