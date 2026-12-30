'use client';

import Link from 'next/link';
import { Icon } from '../../../components/icons';
import button from '../../../components/IconButton.module.css';
import { useMessages } from '../../../components/PreferencesProvider';
import { BELL } from '../../../lib/page-icons';
import styles from './News.module.css';

/** The bell of the header (locked UI), with how many are new. */
export function Bell({ unread }: { unread: number }) {
  const t = useMessages().panel;
  return (
    <Link href="/app/notifications" prefetch={false} className={`${button.icon} ${button.round} ${button.s40} ${styles.bell}`} aria-label={unread > 0 ? `${t.notif} (${unread})` : t.notif}>
      <Icon path={BELL} size={19} strokeWidth={1.9} />
      {unread > 0 ? <span className={styles.count}>{unread > 99 ? '99+' : unread}</span> : null}
    </Link>
  );
}
