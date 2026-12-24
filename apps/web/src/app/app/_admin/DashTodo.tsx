'use client';

import { useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { dayDate } from '../../../lib/date';
import { Nothing, TICK } from './ControlTable';
import styles from './Dashboard.module.css';
import { type TodoKind, type TodoSummary, todoPage, todoTotal } from './dashboard-types';
import { DashCard, ViewAll } from './DashParts';
import { TodoCard } from './TodoCard';
import { TodoTable, TodoTabs } from './TodoList';

/** Lines of the table on the dashboard itself; the rest is behind "View all". */
const LINES = 6;

/** Another day is shown: one tap back to today. */
function BackToToday({ onToday }: { onToday: () => void }) {
  const t = usePreferences().messages.dash;
  return (
    <button type="button" className={styles.viewAll} onClick={onToday}>
      <Icon path={ICON.chevronLeft} size={14} strokeWidth={2.4} />
      {t.backToday}
    </button>
  );
}

/** "To do today": what waits for Super Admin. A computer: a table, the longest waiting first; a phone: one line per kind. */
export function DashTodo({ todo, wide, day = null, onToday, failed }: { todo: TodoSummary | null; wide: boolean; /** Another day than today, chosen in the calendar. */ day?: string | null; onToday: () => void; failed?: () => void }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const [picked, setPicked] = useState<TodoKind | null>(null);
  const title = day ? fill(t.todoOn, { d: dayDate(day) }) : t.todo;
  const back = day ? <BackToToday onToday={onToday} /> : null;
  if (!todo) {
    return (
      <DashCard title={title} side={back}>
        {failed ? <LoadFailed onRetry={failed} /> : <SkeletonList rows={wide ? 5 : 3} label={messages.common.loading} />}
      </DashCard>
    );
  }
  if (!wide) return <TodoCard todo={todo} day={day} back={back} />;
  // The last one of a kind is done: its tab goes away.
  const kind = picked && todo.counts[picked] > 0 ? picked : null;
  const total = todoTotal(todo.counts);
  const count = kind ? todo.counts[kind] : total;
  const rows = todo.first.filter((r) => !kind || r.kind === kind).slice(0, LINES);
  if (total === 0) {
    return (
      <DashCard title={title} side={back}>
        <div className={styles.done}>
          {day ? <Nothing icon={TICK} good title={t.dayFree} sub={t.dayFreeSub} /> : <Nothing icon={TICK} good title={t.done} sub={t.doneSub} />}
        </div>
      </DashCard>
    );
  }
  return (
    <section className={`${styles.card} ${styles.tableCard}`}>
      <div className={styles.tableHead}>
        <h2 className={styles.title}>{title}</h2>
        <TodoTabs counts={todo.counts} value={kind} onChange={setPicked} />
        {back}
        <ViewAll href={todoPage(kind, false, day)} text={fill(t.viewAllN, { n: count })} />
      </div>
      <TodoTable rows={rows} />
    </section>
  );
}
