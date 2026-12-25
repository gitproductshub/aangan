'use client';

import Link from 'next/link';
import { EmptyState } from '../../../components/EmptyState';
import { useMessages } from '../../../components/PreferencesProvider';
import styles from './Site.module.css';

/** A page of the website that is built in one of the next phases. */
export function Soon() {
  const { site: t, common, system } = useMessages();
  return (
    <div className={`${styles.wrap} ${styles.page}`}>
      <h1 className="visually-hidden">{t.nav.properties}</h1>
      <EmptyState
        title={common.comingSoon}
        sub={t.soonProps}
        action={
          <Link href="/" className={styles.soonGo}>
            {system.goHome}
          </Link>
        }
      />
    </div>
  );
}
