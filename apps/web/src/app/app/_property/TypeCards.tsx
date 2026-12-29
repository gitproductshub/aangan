import { LISTING_PURPOSES, type ListingPurpose, purposeFits, tradesIn } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { MODE_ICON } from '../_customer/customer-types';
import type { AccountRole } from '../../../lib/panel-nav';
import { useMember } from '../member-context';
import styles from './Property.module.css';
import { type Entry, nameIn, typeIcon, wordsFor } from './property-types';

/** Sold or given on rent, then what kind of property: one tap on a picture and the next question comes. A developer only sells land (Phase 7.8). */
export function TypeCards({
  purpose,
  onPurpose,
  types,
  value,
  busy = false,
  role: whose,
  onPick,
}: {
  purpose: ListingPurpose;
  /** Left out: sold or on rent is not asked here. */
  onPurpose?: (purpose: ListingPurpose) => void;
  types: Entry[] | null;
  value: string | null;
  busy?: boolean;
  /** Whose property it will be, when somebody else puts it in. */
  role?: AccountRole;
  onPick: (type: Entry) => void;
}) {
  const { messages, locale } = usePreferences();
  const t = messages.property;
  const { role: mine } = useMember();
  const role = whose ?? mine;
  if (!types) return <SkeletonList rows={3} label={messages.common.loading} />;
  return (
    <div className={styles.fields}>
      {role === 'DEVELOPER' || !onPurpose ? null : (
        <div role="group" aria-label={t.purposeLabel} className={styles.purposes}>
          {LISTING_PURPOSES.map((p) => (
            <button key={p} type="button" aria-pressed={p === purpose} disabled={busy} className={styles.purpose} onClick={() => p !== purpose && onPurpose(p)}>
              <Icon path={MODE_ICON[p]} size={20} strokeWidth={1.8} />
              {t.purposes[p]}
            </button>
          ))}
        </div>
      )}
      <div role="group" aria-label={wordsFor(t, { form: null, purpose }).steps.type[0]} className={styles.types}>
        {types
          .filter((type) => purposeFits(purpose, type.form ?? 'OTHER') && tradesIn(role, purpose, type.form ?? 'OTHER'))
          .map((type) => (
            <button key={type.id} type="button" aria-pressed={type.id === value} disabled={busy} className={styles.type} onClick={() => onPick(type)}>
              <span className={styles.typeMark}>
                <Icon path={typeIcon(type.id, type.form)} size={28} strokeWidth={1.7} />
              </span>
              {nameIn(type, locale)}
            </button>
          ))}
      </div>
    </div>
  );
}
