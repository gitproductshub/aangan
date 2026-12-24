'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import admin from './Admin.module.css';
import { Nothing, TICK, useControlTable } from './ControlTable';
import styles from './Dashboard.module.css';
import type { TodoCounts, TodoKind, TodoRow } from './dashboard-types';
import members from './Members.module.css';
import { TodoLines, TodoTable, TodoTabs } from './TodoList';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

/** "View all" of the to-do card: the whole list, page by page. */
export function TodoScreen() {
  const { messages } = usePreferences();
  const t = messages.dash;
  const wide = useControlTable();
  const [counts, setCounts] = useState<TodoCounts | null>(null);
  const [kind, setKind] = useState<TodoKind | null>(null);
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<TodoRow>(`/admin/todo${kind ? `?kind=${kind}` : ''}`, place, setPlace);
  const load = useCallback(async () => {
    const res = await api<TodoCounts>('/admin/todo/counts');
    if (res.ok) setCounts(res.data);
  }, []);
  useRefresh(load);
  const pick = (next: TodoKind | null) => {
    setPlace(FIRST);
    setKind(next);
  };
  const Rows = wide ? TodoTable : TodoLines;
  return (
    <div className={styles.page}>
      <Link href="/app" className={`${admin.back} ${styles.back}`}>
        <Icon path={ICON.chevronLeft} size={18} />
        {messages.panel.title.home}
      </Link>
      <section className={wide ? `${styles.card} ${styles.tableCard}` : styles.card}>
        {counts ? (
          <div className={wide ? styles.tableHead : undefined}>
            <TodoTabs counts={counts} value={kind} onChange={pick} chips={!wide} />
          </div>
        ) : null}
        {!list.items ? (
          <div className={members.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={6} label={messages.common.loading} />}</div>
        ) : list.items.length === 0 ? (
          <Nothing icon={TICK} good title={t.done} sub={t.doneSub} />
        ) : (
          <>
            <Rows rows={list.items} />
            <div className={`${members.foot} ${styles.listFoot}`}>
              <ListFooter {...list.pager} />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
