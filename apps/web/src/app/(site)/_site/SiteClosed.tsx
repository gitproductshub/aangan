'use client';

import Link from 'next/link';
import { EmptyState } from '../../../components/EmptyState';
import { usePreferences } from '../../../components/PreferencesProvider';
import styles from './Site.module.css';

/** A page of the website that Super Admin switched off for now (Phase 10.5): "Coming soon". One that he hid is not found at all. */
export function SiteClosed() {
  const [title = '', sub = '', home = ''] = usePreferences().messages.site.closed;
  return (
    <div className={`${styles.wrap} ${styles.page}`}>
      <h1 className="visually-hidden">{title}</h1>
      <EmptyState
        title={title}
        sub={sub}
        action={
          <Link href="/" className={styles.soonGo}>
            {home}
          </Link>
        }
      />
    </div>
  );
}
