import { useMessages } from '../../../components/PreferencesProvider';
import { type AgreementKind, type Terms, termRows } from './agreement-types';
import styles from './Agreement.module.css';

export function TermList({ terms, kind }: { terms: Terms; kind: AgreementKind }) {
  return (
    <dl className={styles.terms}>
      {termRows(terms, kind, useMessages().agreement).map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
