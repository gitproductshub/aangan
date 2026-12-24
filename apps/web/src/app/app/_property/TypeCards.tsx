import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import styles from './Property.module.css';
import { type Entry, nameIn, typeIcon } from './property-types';

/** What kind of property: one tap on a picture and the next question comes. */
export function TypeCards({ types, value, busy = false, onPick }: { types: Entry[] | null; value: string | null; busy?: boolean; onPick: (type: Entry) => void }) {
  const { messages, locale } = usePreferences();
  if (!types) return <SkeletonList rows={3} label={messages.common.loading} />;
  return (
    <div role="group" aria-label={messages.property.steps.type[0]} className={styles.types}>
      {types.map((type) => (
        <button key={type.id} type="button" aria-pressed={type.id === value} disabled={busy} className={styles.type} onClick={() => onPick(type)}>
          <span className={styles.typeMark}>
            <Icon path={typeIcon(type.id, type.form)} size={28} strokeWidth={1.7} />
          </span>
          {nameIn(type, locale)}
        </button>
      ))}
    </div>
  );
}
