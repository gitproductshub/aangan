import { useMessages } from '../../../components/PreferencesProvider';
import styles from './Customer.module.css';
import type { CustomerStart } from './customer-types';

/** The answers of the first-time questions; "Change" opens the same questions again. */
export function AboutMe({ start, onChange }: { start: CustomerStart; onChange: () => void }) {
  const messages = useMessages();
  const t = messages.customer;
  const lines: [string, string][] = [
    [t.iWant, start.kinds.map((k) => t.kinds[k][0]).join(', ')],
    [messages.settings.city, start.city ?? ''],
    [messages.settings.phone, start.phoneMasked ?? ''],
  ];
  return (
    <section className={`${styles.card} ${styles.about}`} aria-label={t.aboutMe}>
      <div className={styles.aboutHead}>
        <h2 className={styles.aboutTitle}>{t.aboutMe}</h2>
        <button type="button" className={styles.change} onClick={onChange}>
          {t.change}
        </button>
      </div>
      <dl className={styles.facts}>
        {lines.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || '-'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
