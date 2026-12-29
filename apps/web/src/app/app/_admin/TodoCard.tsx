'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dayDate } from '../../../lib/date';
import { daysUntil, isLate, TODO_KINDS, type TodoKind, todoPage, type TodoSummary, todoTotal } from './dashboard-types';
import { TICK } from './ControlTable';
import { waitedText } from './member-types';
import styles from './TodoCard.module.css';
import { todoName, WORK_ICON } from './TodoList';

/** What stands small under the kind: one item = who and when; more = how many are late and the longest waiting. */
function Under({ kind, n, todo }: { kind: TodoKind; n: number; todo: TodoSummary }) {
  const { messages, locale } = usePreferences();
  const t = messages.dash;
  const oldest = todo.first.find((r) => r.kind === kind);
  if (!oldest) return null;
  const days = daysUntil(oldest.at);
  const when = (words: typeof t.ending) => (days <= 0 ? words.today : days === 1 ? words.tomorrow : fill(words.days, { n: days }));
  const time = kind === 'demo' ? when(t.ending) : waitedText(oldest.at, locale);
  if (n === 1) {
    return (
      <>
        <span className={styles.who}>{todoName(messages, oldest)},</span>
        <span className={styles.when}>
          {' '}
          {isLate(oldest) ? <b>{time}</b> : time}
        </span>
      </>
    );
  }
  if (kind === 'demo') return <span className={styles.who}>{when(t.firstEnds)}</span>;
  if (todo.late[kind] === 0) return <span className={styles.who}>{fill(t.oldestIs, { t: time })}</span>;
  return (
    <span className={styles.who}>
      <b>{fill(t.lateN, { n: todo.late[kind] })}</b>, {fill(t.oldest, { t: time })}
    </span>
  );
}

/**
 * "To do today" on a phone (LOCKED by the owner's photos, 24/12/2026): one line per kind of work, never one per person, so
 * the card stays as high with 2,000 waiting items as with 4. A later Part adds its kind to TODO_KINDS.
 * Another day of the calendar: only the work of that day, "Today" goes back.
 */
export function TodoCard({ todo, day = null, back = null }: { todo: TodoSummary; day?: string | null; back?: ReactNode }) {
  const t = usePreferences().messages.dash;
  const [picked, setPicked] = useState(false);
  const lateTotal = todoTotal(todo.late);
  // The last late one is done: all of them again.
  const lateOnly = picked && lateTotal > 0 && !day;
  const numbers = lateOnly ? todo.late : todo.counts;
  const total = todoTotal(numbers);
  if (total === 0) {
    return (
      <section className={`${styles.card} ${styles.done}`}>
        <span className={styles.doneTile}>
          <Icon path={TICK} size={24} strokeWidth={2.2} />
        </span>
        <div>
          <h2 className={styles.title}>{day ? t.dayFree : t.done}</h2>
          <p className={styles.sub}>{day ? dayDate(day) : t.doneHere}</p>
        </div>
        {back}
      </section>
    );
  }
  // The kind with the oldest item first (what is late is always the oldest); demos that end stay last.
  const since = (k: TodoKind) => (k === 'demo' ? Number.MAX_VALUE : Date.parse(todo.oldest[k] ?? ''));
  const kinds = TODO_KINDS.filter((k) => numbers[k] > 0).sort((a, b) => since(a) - since(b));
  const sub = lateOnly ? (total === 1 ? t.areLateOne : t.areLate) : total === 1 ? t.areWaitingOne : t.areWaiting;
  return (
    <section className={styles.card}>
      <div className={styles.head}>
        <div>
          <h2 className={styles.title}>{day ? fill(t.todoOn, { d: dayDate(day) }) : t.todo}</h2>
          <p className={styles.sub} aria-live="polite">
            {fill(sub, { n: total })}
          </p>
        </div>
        {back ?? (lateTotal > 0 ? (
          <button type="button" className={styles.latePill} aria-pressed={lateOnly} onClick={() => setPicked(!lateOnly)}>
            {fill(t.lateN, { n: lateTotal })}
            <Icon path={lateOnly ? ICON.close : ICON.chevronRight} size={14} strokeWidth={2.4} />
          </button>
        ) : null)}
      </div>
      <ul className={styles.kinds}>
        {kinds.map((kind) => (
          <li key={kind}>
            <Link href={todoPage(kind, lateOnly, day)} prefetch={false} className={styles.kind}>
              <span className={styles.tile}>
                <Icon path={WORK_ICON[kind]} size={21} />
              </span>
              <span className={styles.rest}>
                <span className={styles.text}>
                  <span className={styles.name}>{t.lines[kind]}</span>
                  <span className={styles.under}>
                    <Under kind={kind} n={numbers[kind]} todo={todo} />
                  </span>
                </span>
                <span className={styles.number}>{numbers[kind]}</span>
                <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
