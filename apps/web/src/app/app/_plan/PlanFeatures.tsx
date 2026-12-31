import { type FeatureKey, type FeatureRole, PLAN_FEATURES } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { TICK } from '../_admin/ControlTable';
import { LOCK } from '../_diary/DiaryFrame';
import styles from './Plan.module.css';

/** What a plan has, and with a lock what it does not have. `where`: beside a lock, "In Premium". */
export function PlanFeatures({ role, features, where }: { role: FeatureRole; features: readonly FeatureKey[]; where?: (key: FeatureKey) => string | null }) {
  const { plans: t, switches } = useMessages();
  return (
    <ul className={styles.has} aria-label={t.has}>
      {PLAN_FEATURES[role].map((key) => {
        const has = features.includes(key);
        const at = has ? null : where?.(key);
        return (
          <li key={key} data-not={has ? undefined : ''}>
            <Icon path={has ? TICK : LOCK} size={16} strokeWidth={has ? 2.8 : 2} />
            <span>{switches.names[key]}</span>
            {at ? <small>{at}</small> : has ? null : <span className={styles.hidden}>{t.notIn}</span>}
          </li>
        );
      })}
    </ul>
  );
}
