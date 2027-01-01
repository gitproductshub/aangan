'use client';

import Link from 'next/link';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { dateText } from '../../../lib/date';
import { BILL, FLAG, MEGAPHONE, STAR } from '../../../lib/page-icons';
import { ROLE_ICONS } from '../../../lib/role-icons';
import { ADD_ICON, initials, SECTION_ICON } from '../../../lib/panel-nav';
import { CityCell } from './ControlTable';
import styles from './Dashboard.module.css';
import { LOCK } from '../_diary/DiaryFrame';
import { isLate, TODO_KINDS, todoItem, type TodoCounts, type TodoKind, type TodoRow, todoTotal } from './dashboard-types';
import { HOURGLASS } from './DemoMembers';
import { MemberCell } from './MemberRows';
import { waitedText } from './member-types';
import members from './Members.module.css';
import { ARROW, CLOCK } from './MembersTop';
import { Seg, Where } from './DashParts';

export const SHIELD = 'M12 3l7.5 3v5.5c0 4.5-3 8-7.5 9.5c-4.5-1.5-7.5-5-7.5-9.5V6zM9 12l2.2 2.2L15 10';
export const PHONE = 'M5 4h4l1.7 4.5L8.5 10a11 11 0 0 0 5.5 5.5l1.5-2.2L20 15v4a1.5 1.5 0 0 1-1.6 1.5C10.5 20 4 13.5 3.5 5.6A1.5 1.5 0 0 1 5 4z';
export const WORK_ICON: Record<TodoKind, string> = { account: ADD_ICON.member, listing: SECTION_ICON.home, project: SECTION_ICON.projects, ticket: SECTION_ICON.tickets, complaint: FLAG, rera: SHIELD, shop: ROLE_ICONS.vendor, review: STAR, locker: LOCK, payment: BILL, ad: MEGAPHONE, phone: PHONE, demo: HOURGLASS };
const buttonText = (m: Messages, kind: TodoKind) => (kind === 'rera' || kind === 'shop' ? m.dash.check : kind === 'demo' ? m.demo.change : kind === 'ticket' || kind === 'complaint' ? m.admin.view : m.admin.review);
/** Somebody without an account may write without a name. */
export const todoName = (m: Messages, row: TodoRow) => row.fullName || m.tickets.noAccount;

/** All / New accounts / RERA / Phone / Demos: only the kinds where something waits. */
export function TodoTabs({ counts, value, onChange, chips }: { counts: TodoCounts; value: TodoKind | null; onChange: (kind: TodoKind | null) => void; chips?: boolean }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const options = [{ value: 'all' as const, label: messages.admin.all, count: todoTotal(counts) }, ...TODO_KINDS.filter((k) => counts[k] > 0).map((k) => ({ value: k, label: t.kinds[k], count: counts[k] }))];
  const pick = (v: TodoKind | 'all') => onChange(v === 'all' ? null : v);
  if (!chips) return <Seg label={t.todo} options={options} value={value ?? 'all'} onChange={pick} />;
  return (
    <div role="group" aria-label={t.todo} className={styles.chips}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === (value ?? 'all')} onClick={() => pick(o.value)}>
          {o.label}
          <span className={styles.chipCount}>{o.count}</span>
        </button>
      ))}
    </div>
  );
}

function Waited({ row, short }: { row: TodoRow; short?: boolean }) {
  const { messages, locale } = usePreferences();
  const ends = dateText(row.at);
  return (
    <span className={isLate(row) ? `${styles.waited} ${styles.late}` : styles.waited}>
      <Icon path={CLOCK} size={14} />
      {row.kind === 'demo' ? (short ? ends : fill(messages.dash.ends, { d: ends })) : waitedText(row.at, locale)}
    </span>
  );
}

/** Computer: a table; the button (and the whole line) opens that item on the page where it is decided. */
export function TodoTable({ rows }: { rows: TodoRow[] }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const a = messages.admin;
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          {[a.member, a.role, a.city, t.workLabel, t.waiting, a.action].map((label) => (
            <th key={label} scope="col">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>
              <div className={members.who}>
                <MemberCell member={{ fullName: todoName(messages, r), email: r.email ?? '' }} />
              </div>
            </td>
            <td>{r.role ? <span className={styles.role}>{messages.panel.role[r.role]}</span> : '—'}</td>
            <td>
              <CityCell city={r.city} />
            </td>
            <td>
              <span className={styles.work}>
                <span className={styles.workIcon}>
                  <Icon path={WORK_ICON[r.kind]} size={15} />
                </span>
                {t.work[r.kind]}
              </span>
            </td>
            <td>
              <Waited row={r} />
            </td>
            <td>
              <Link href={todoItem(r)} prefetch={false} className={`${styles.go} ${styles.rowLink}`} aria-label={`${buttonText(messages, r.kind)}: ${todoName(messages, r)}`}>
                {buttonText(messages, r.kind)}
                <Icon path={ARROW} size={14} />
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Phone: who, role and city, what to do and how long it waits; the whole line is the button. */
export function TodoLines({ rows }: { rows: TodoRow[] }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  return (
    <ul className={styles.lines}>
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={todoItem(r)} prefetch={false} className={styles.line}>
            <span className={styles.face} aria-hidden="true">
              {initials(todoName(messages, r))}
            </span>
            <span className={styles.lineText}>
              <span className={styles.lineName}>{todoName(messages, r)}</span>
              {r.role ? <Where role={r.role} city={r.city} /> : null}
              <span className={styles.lineWork}>
                <span className={styles.lineKind}>
                  <Icon path={WORK_ICON[r.kind]} size={15} />
                  <span>{r.kind === 'phone' ? t.phoneShort : t.work[r.kind]}</span>
                </span>
                <Waited row={r} short />
              </span>
            </span>
            <span className={`${styles.arrow} ${styles.arrowMain}`}>
              <Icon path={ARROW} size={17} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
