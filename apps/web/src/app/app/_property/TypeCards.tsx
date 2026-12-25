import { LISTING_PURPOSES, type ListingPurpose, purposeFits } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { MODE_ICON } from '../_customer/customer-types';
import styles from './Property.module.css';
import { type Entry, nameIn, typeIcon, wordsFor } from './property-types';

/** Sold or given on rent, then what kind of property: one tap on a picture and the next question comes. */
export function TypeCards({
  purpose,
  onPurpose,
  types,
  value,
  busy = false,
  onPick,
}: {
  purpose: ListingPurpose;
  onPurpose: (purpose: ListingPurpose) => void;
  types: Entry[] | null;
  value: string | null;
  busy?: boolean;
  onPick: (type: Entry) => void;
}) {
  const { messages, locale } = usePreferences();
  const t = messages.property;
  if (!types) return <SkeletonList rows={3} label={messages.common.loading} />;
  return (
    <div className={styles.fields}>
      <div role="group" aria-label={t.purposeLabel} className={styles.purposes}>
        {LISTING_PURPOSES.map((p) => (
          <button key={p} type="button" aria-pressed={p === purpose} disabled={busy} className={styles.purpose} onClick={() => p !== purpose && onPurpose(p)}>
            <Icon path={MODE_ICON[p]} size={20} strokeWidth={1.8} />
            {t.purposes[p]}
          </button>
        ))}
      </div>
      <div role="group" aria-label={wordsFor(t, { form: null, purpose }).steps.type[0]} className={styles.types}>
        {types
          .filter((type) => purposeFits(purpose, type.form ?? 'OTHER'))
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
