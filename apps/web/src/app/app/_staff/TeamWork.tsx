'use client';

import Link from 'next/link';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { initials } from '../../../lib/panel-nav';
import control from '../_admin/ControlTable.module.css';
import { DashCard, ViewAll } from '../_admin/DashParts';
import styles from './Staff.module.css';
import type { TeamPerson } from './today-types';

/** "Team workload" of a Team Lead (P7 Dashboard; Phase 9.11): what nobody has yet, and how much each one has; the fullest hands on top. */
export function TeamWork({ free, people }: { free: number; people: TeamPerson[] }) {
  const { messages } = usePreferences();
  const t = messages.staffToday;
  const most = Math.max(1, ...people.map((p) => p.open));
  const roles: Record<string, string> = messages.staff.names;
  return (
    <DashCard title={t.team} sub={t.teamSub} side={<ViewAll href="/app/tickets?show=ALL" text={t.seeAll} label={`${t.team}: ${t.seeAll}`} />}>
      {free > 0 ? (
        <div className={styles.free}>
          <span>
            <b>{free}</b> {t.free}
          </span>
          <Link href="/app/tickets?show=FREE" prefetch={false} className={control.add}>
            {t.giveOut}
          </Link>
        </div>
      ) : null}
      <ul className={styles.team}>
        {people.map((p) => (
          <li key={p.id}>
            <span className={styles.face} aria-hidden="true">
              {initials(p.name)}
            </span>
            <span className={styles.who}>
              <b>{p.name}</b>
              <small>{p.role === null ? messages.panel.role.SUPER_ADMIN : (roles[p.role] ?? p.role)}</small>
            </span>
            <span className={styles.load}>
              <i aria-hidden="true">
                <i style={{ width: `${Math.round((p.open / most) * 100)}%` }} />
              </i>
              <span>
                <b>{fill(t.openN, { n: p.open })}</b>
                {p.late > 0 ? <em>{fill(t.lateN, { n: p.late })}</em> : null}
                <small>{fill(t.solvedN, { n: p.solved })}</small>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </DashCard>
  );
}
