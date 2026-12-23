'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import styles from './Admin.module.css';

/** "< Settings" on top of Super Admin's own setting pages. */
export function BackToSettings() {
  const t = useMessages().panel.title;
  return (
    <Link href="/app/settings" className={styles.back}>
      <Icon path={ICON.chevronLeft} size={18} />
      {t.settings}
    </Link>
  );
}
