import { useMessages } from '../../../components/PreferencesProvider';
import { type Terms, termRows } from './agreement-types';
import styles from './Agreement.module.css';

export function TermList({ terms }: { terms: Terms }) {
  return (
    <dl className={styles.terms}>
      {termRows(terms, useMessages().agreement).map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
