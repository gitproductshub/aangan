import { Icon } from '../../../components/icons';
import styles from './Members.module.css';

/** The square of a tick box; its button carries role="checkbox" and aria-checked (true / false / mixed). */
export function TickBox({ size = 24 }: { size?: 20 | 24 }) {
  return (
    <span className={`${styles.tick} ${size === 20 ? styles.tickSmall : ''}`} aria-hidden="true">
      <Icon path="M5 12l5 5l10-10" size={size === 20 ? 13 : 15} strokeWidth={3.4} className={styles.tickYes} />
      <Icon path="M6 12h12" size={size === 20 ? 13 : 15} strokeWidth={3.4} className={styles.tickSome} />
    </span>
  );
}
