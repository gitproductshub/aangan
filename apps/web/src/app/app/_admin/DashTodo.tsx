'use client';

import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { Nothing, TICK } from './ControlTable';
import styles from './Dashboard.module.css';
import { type DashboardData, type TodoKind, todoPage, todoTotal } from './dashboard-types';
import { DashCard, ViewAll } from './DashParts';
import { TodoCard } from './TodoCard';
import { TodoTable, TodoTabs } from './TodoList';

/** Lines of the table on the dashboard itself; the rest is behind "View all". */
const LINES = 6;

/** "To do today": what waits for Super Admin. A computer: a table, the longest waiting first; a phone: one line per kind. */
export function DashTodo({ todo, wide }: { todo: DashboardData['todo'] | null; wide: boolean }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const [picked, setPicked] = useState<TodoKind | null>(null);
  if (!todo) {
    return (
      <DashCard title={t.todo}>
        <SkeletonList rows={wide ? 5 : 3} label={messages.common.loading} />
      </DashCard>
    );
  }
  if (!wide) return <TodoCard todo={todo} />;
  // The last one of a kind is done: its tab goes away.
  const kind = picked && todo.counts[picked] > 0 ? picked : null;
  const total = todoTotal(todo.counts);
  const count = kind ? todo.counts[kind] : total;
  const rows = todo.first.filter((r) => !kind || r.kind === kind).slice(0, LINES);
  if (total === 0) {
    return (
      <DashCard title={t.todo}>
        <div className={styles.done}>
          <Nothing icon={TICK} good title={t.done} sub={t.doneSub} />
        </div>
      </DashCard>
    );
  }
  return (
    <section className={`${styles.card} ${styles.tableCard}`}>
      <div className={styles.tableHead}>
        <h2 className={styles.title}>{t.todo}</h2>
        <TodoTabs counts={todo.counts} value={kind} onChange={setPicked} />
        <ViewAll href={todoPage(kind)} text={fill(t.viewAllN, { n: count })} />
      </div>
      <TodoTable rows={rows} />
    </section>
  );
}
