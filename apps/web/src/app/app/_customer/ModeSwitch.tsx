import { CUSTOMER_MODES, type CustomerMode } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import styles from './Customer.module.css';
import { MODE_ICON } from './customer-types';

/** BUY / SELL / RENT (P5 "Mode switch"): one login, one dashboard, three ways to use it. */
export function ModeSwitch({ mode, onPick }: { mode: CustomerMode; onPick: (mode: CustomerMode) => void }) {
  const t = useMessages().customer;
  return (
    <div role="group" aria-label={t.modeLabel} className={styles.switch}>
      {CUSTOMER_MODES.map((m) => (
        <button key={m} type="button" aria-pressed={m === mode} className={styles.mode} onClick={() => m !== mode && onPick(m)}>
          <Icon path={MODE_ICON[m]} size={20} strokeWidth={1.9} />
          {t.modes[m]}
        </button>
      ))}
    </div>
  );
}
