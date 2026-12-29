import { Chip } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { MEMBER_ROLES, type MemberRole } from '../_admin/member-types';
import styles from './Content.module.css';

/** For whom: one role or more. */
export function RolesPick({ roles, onChange }: { roles: MemberRole[]; onChange: (roles: MemberRole[]) => void }) {
  const { messages } = usePreferences();
  const t = messages.helpContent;
  const all = roles.length === MEMBER_ROLES.length;
  return (
    <div>
      <p className={styles.label}>{t.forWhom}</p>
      <div role="group" aria-label={t.forWhom} className={styles.chips}>
        <Chip selected={all} onClick={() => onChange(all ? [] : [...MEMBER_ROLES])}>
          {t.everybody}
        </Chip>
        {MEMBER_ROLES.map((r) => (
          <Chip key={r} selected={!all && roles.includes(r)} onClick={() => onChange(all ? [r] : roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r])}>
            {messages.panel.role[r]}
          </Chip>
        ))}
      </div>
    </div>
  );
}
