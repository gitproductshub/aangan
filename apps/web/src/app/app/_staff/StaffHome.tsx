'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { type MenuWord, menuOf } from '../../../lib/panel-menu';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { Nothing } from '../_admin/ControlTable';
import { DashCard } from '../_admin/DashParts';
import { useRefresh } from '../_admin/useRefresh';
import board from '../_board/Board.module.css';
import { SupportReport } from '../_content/SupportReport';
import home from '../_customer/Customer.module.css';
import { useMember } from '../member-context';
import { MyWork } from './MyWork';
import styles from './Staff.module.css';
import { StaffTodo } from './StaffTodo';
import { TeamWork } from './TeamWork';
import type { StaffToday } from './today-types';

/** Coming back to Home shows the last numbers at once, then the new ones (this tab, this login only). */
let kept: { id: string; today: StaffToday } | null = null;

/** Pages whose work stands in "To do today"; the others get a line below. */
const IN_TODO: MenuWord[] = ['tickets', 'complaints', 'followUp', 'checks', 'phones', 'rera', 'shops'];

/** Home of staff (P7 Dashboard; Phase 9.11): what to do today, his own tickets with their timer, for a lead the work of the team; then every page of his rights. */
export function StaffHome() {
  const { common, dash, panelMenu, staffPanel: t, staffToday } = useMessages();
  const member = useMember();
  const [today, setToday] = useState<StaffToday | null>(() => (kept?.id === member.id ? kept.today : null));
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<StaffToday>('/staff/today');
    setFailed(!res.ok);
    if (!res.ok) return;
    kept = { id: member.id, today: res.data };
    setToday(res.data);
  }, [member.id]);
  useRefresh(load);
  const pages = menuOf(member).filter(({ rights }) => rights);
  const hints: Partial<Record<MenuWord, string>> = t.hints;
  // An Analyst has nothing but the reports: they stand here at once.
  if (pages.length === 1 && pages[0]?.word === 'reports') return <SupportReport />;
  const more = today?.todo ? pages.filter(({ word }) => !IN_TODO.includes(word)) : pages;
  return (
    <div className={home.page}>
      {pages.length === 0 ? null : !today ? (
        <DashCard title={dash.todo}>{failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={common.loading} />}</DashCard>
      ) : today.todo ? (
        <div className={styles.board}>
          <StaffTodo work={today.todo} />
          {today.mine ? <MyWork {...today.mine} /> : null}
          {today.team ? <TeamWork {...today.team} /> : null}
        </div>
      ) : null}
      {pages.length > 0 && (more.length === 0 || (!today && !failed)) ? null : (
        <section className={home.card} aria-label={staffToday.pages}>
          {pages.length === 0 ? (
            <Nothing icon={SECTION_ICON.tickets} title={t.nothing} sub={t.nothingSub} />
          ) : (
            <>
              <div className={home.hero}>
                <div className={home.heroText}>
                  <h2 className={home.heroTitle}>{staffToday.pages}</h2>
                  <p className={home.heroSub}>{t.homeSub}</p>
                </div>
              </div>
              <ul className={`${home.jobs} ${board.work}`}>
                {more.map(({ href, icon, word }) => (
                  <li key={href}>
                    <Link href={href} className={home.job} prefetch={false}>
                      <span className={home.jobIcon}>
                        <Icon path={icon} size={21} strokeWidth={1.9} />
                      </span>
                      <span className={home.jobText}>
                        <b>{panelMenu[word]}</b>
                        <span>{hints[word]}</span>
                      </span>
                      <Icon path={ICON.chevronRight} size={18} className={home.go} />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
