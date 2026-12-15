import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

/** Empty screen: says what happened and what to do next, with one big button (Common p4). */
export function EmptyState({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <p className={styles.title}>{title}</p>
      {sub ? <p className={styles.sub}>{sub}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
