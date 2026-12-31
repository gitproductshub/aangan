'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { BADGE, CALLS, CHECK, COIN, FLAG, PHONE } from '../../../lib/page-icons';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { ROLE_ICONS } from '../../../lib/role-icons';
import { TICK } from '../_admin/ControlTable';
import { daysUntil } from '../_admin/dashboard-types';
import { HOURGLASS } from '../_admin/DemoMembers';
import { waitedText } from '../_admin/member-types';
import todo from '../_admin/TodoCard.module.css';
import styles from './Staff.module.css';
import type { StaffWork, WaitingWork } from './today-types';

/** Where each kind of work is done. */
const WORK: Record<StaffWork, { icon: string; href: string }> = {
  ticket: { icon: SECTION_ICON.tickets, href: '/app/tickets?show=FREE' },
  complaint: { icon: FLAG, href: '/app/complaints' },
  listing: { icon: SECTION_ICON.home, href: '/app/listings?show=WAITING' },
  check: { icon: CHECK, href: '/app/listings/check' },
  rera: { icon: BADGE, href: '/app/settings/rera' },
  shop: { icon: ROLE_ICONS.vendor, href: '/app/settings/shops' },
  phone: { icon: PHONE, href: '/app/settings/phones' },
  payment: { icon: COIN, href: '/app/payments?show=check' },
  call: { icon: CALLS, href: '/app/follow-up' },
  demo: { icon: HOURGLASS, href: '/app/follow-up?list=ENDING' },
};

/** "Aaj kya karna hai" of staff (P7 Dashboard; Phase 9.11): one line per kind of work, as the owner's card of Super Admin; only the kinds of his rights. */
export function StaffTodo({ work }: { work: WaitingWork[] }) {
  const { messages, locale } = usePreferences();
  const { dash: d, staffToday: t } = messages;
  const some = work.filter((w) => w.n > 0);
  const total = some.reduce((n, w) => n + w.n, 0);
  if (total === 0) {
    return (
      <section className={`${todo.card} ${todo.done}`} aria-label={d.todo}>
        <span className={todo.doneTile}>
          <Icon path={TICK} size={24} strokeWidth={2.2} />
        </span>
        <div>
          <h2 className={todo.title}>{d.done}</h2>
          <p className={todo.sub}>{d.doneHere}</p>
        </div>
      </section>
    );
  }
  const under = ({ kind, late, oldest }: WaitingWork) => {
    if (!oldest) return null;
    if (kind === 'demo') {
      const days = daysUntil(oldest);
      return days <= 0 ? d.firstEnds.today : days === 1 ? d.firstEnds.tomorrow : fill(d.firstEnds.days, { n: days });
    }
    const since = waitedText(oldest, locale);
    if (late === 0) return fill(d.oldestIs, { t: since });
    return (
      <>
        <b>{fill(d.lateN, { n: late })}</b>, {fill(d.oldest, { t: since })}
      </>
    );
  };
  return (
    <section className={todo.card} aria-label={d.todo}>
      <div className={todo.head}>
        <div>
          <h2 className={todo.title}>{d.todo}</h2>
          <p className={todo.sub}>{total === 1 ? d.areWaitingOne : fill(d.areWaiting, { n: total })}</p>
        </div>
      </div>
      <ul className={todo.kinds}>
        {some.map((w) => (
          <li key={w.kind}>
            <Link href={WORK[w.kind].href} prefetch={false} className={`${todo.kind} ${styles.kind}`}>
              <span className={todo.tile}>
                <Icon path={WORK[w.kind].icon} size={21} />
              </span>
              <span className={todo.rest}>
                <span className={todo.text}>
                  <span className={todo.name}>{t.lines[w.kind]}</span>
                  <span className={todo.under}>
                    <span className={todo.who}>{under(w)}</span>
                  </span>
                </span>
                <span className={todo.number}>{w.n}</span>
                <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
