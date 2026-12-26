'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { type TodoCounts, todoPage } from './dashboard-types';
import look from './Listings.module.css';
import styles from './Members.module.css';
import { ARROW } from './MembersTop';
import { useRefresh } from './useRefresh';

/** Over the members' queue, only while a listing or a project waits too: the way to that queue. */
export function ListingsStrip() {
  const { messages } = usePreferences();
  const [counts, setCounts] = useState<TodoCounts | null>(null);
  const load = useCallback(async () => {
    const res = await api<TodoCounts>('/admin/todo/counts');
    if (res.ok) setCounts(res.data);
  }, []);
  useRefresh(load);
  const lines = [
    ['listing', SECTION_ICON.home, messages.listings],
    ['project', SECTION_ICON.projects, messages.projects.admin],
  ] as const;
  return lines.map(([kind, icon, t]) => {
    const n = counts?.[kind] ?? 0;
    return n === 0 ? null : (
    <div key={kind} className={`${styles.strip} ${look.strip}`}>
        <span className={`${styles.statIcon} ${styles.stripIcon} ${styles.warn}`}>
          <Icon path={icon} size={18} />
        </span>
        <div className={styles.stripText}>
          <p className={styles.stripTitle}>{n === 1 ? t.waitStripOne : fill(t.waitStrip, { n })}</p>
          <p className={styles.stripSub}>{t.waitStripSub}</p>
        </div>
        <Link href={todoPage(kind)} className={styles.stripButton}>
          {messages.admin.review}
          <Icon path={ARROW} size={14} strokeWidth={2.4} />
        </Link>
      </div>
    );
  });
}
