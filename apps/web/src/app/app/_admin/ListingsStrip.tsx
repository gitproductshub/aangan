'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import type { TodoCounts } from './dashboard-types';
import look from './Listings.module.css';
import styles from './Members.module.css';
import { ARROW } from './MembersTop';
import { useRefresh } from './useRefresh';

/** Over the members' queue, only while a listing waits too: the way to that queue. */
export function ListingsStrip() {
  const { messages } = usePreferences();
  const t = messages.listings;
  const [n, setN] = useState(0);
  const load = useCallback(async () => {
    const res = await api<TodoCounts>('/admin/todo/counts');
    if (res.ok) setN(res.data.listing);
  }, []);
  useRefresh(load);
  if (!n) return null;
  return (
    <div className={`${styles.strip} ${look.strip}`}>
      <span className={`${styles.statIcon} ${styles.stripIcon} ${styles.warn}`}>
        <Icon path={SECTION_ICON.home} size={18} />
      </span>
      <div className={styles.stripText}>
        <p className={styles.stripTitle}>{n === 1 ? t.waitStripOne : fill(t.waitStrip, { n })}</p>
        <p className={styles.stripSub}>{t.waitStripSub}</p>
      </div>
      <Link href="/app/listings?show=WAITING" className={styles.stripButton}>
        {messages.admin.review}
        <Icon path={ARROW} size={14} strokeWidth={2.4} />
      </Link>
    </div>
  );
}
