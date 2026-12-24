'use client';

import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { Nothing, TICK } from './ControlTable';
import styles from './Dashboard.module.css';
import { type DashboardData, type TodoKind, todoPage, todoTotal } from './dashboard-types';
import { DashCard, FootLink, ViewAll } from './DashParts';
import { TodoLines, TodoTable, TodoTabs } from './TodoList';

/** Lines on the dashboard itself; the rest is behind "View all". */
const LINES = { wide: 6, phone: 5 };

/** "To do today": what waits for Super Admin, the longest waiting first. */
export function DashTodo({ todo, wide }: { todo: DashboardData['todo'] | null; wide: boolean }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const [picked, setPicked] = useState<TodoKind | null>(null);
  if (!todo) {
    return (
      <DashCard title={t.todo}>
        <SkeletonList rows={LINES.phone} label={messages.common.loading} />
      </DashCard>
    );
  }
  // The last one of a kind is done: its tab goes away.
  const kind = picked && todo.counts[picked] > 0 ? picked : null;
  const total = todoTotal(todo.counts);
  const count = kind ? todo.counts[kind] : total;
  const rows = todo.first.filter((r) => !kind || r.kind === kind).slice(0, wide ? LINES.wide : LINES.phone);
  if (total === 0) {
    return (
      <DashCard title={t.todo}>
        <div className={styles.done}>
          <Nothing icon={TICK} good title={t.done} sub={t.doneSub} />
        </div>
      </DashCard>
    );
  }
  const all = { href: todoPage(kind), text: fill(t.viewAllN, { n: count }) };
  if (!wide) {
    return (
      <DashCard title={t.todo} side={<span className={styles.count}>{total}</span>}>
        <TodoTabs counts={todo.counts} value={kind} onChange={setPicked} chips />
        <TodoLines rows={rows} />
        <FootLink {...all} />
      </DashCard>
    );
  }
  return (
    <section className={`${styles.card} ${styles.tableCard}`}>
      <div className={styles.tableHead}>
        <h2 className={styles.title}>{t.todo}</h2>
        <TodoTabs counts={todo.counts} value={kind} onChange={setPicked} />
        <ViewAll {...all} />
      </div>
      <TodoTable rows={rows} />
    </section>
  );
}
