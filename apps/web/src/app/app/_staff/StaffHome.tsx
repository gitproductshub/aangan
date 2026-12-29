'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { type MenuWord, menuOf } from '../../../lib/panel-menu';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { Nothing } from '../_admin/ControlTable';
import agreement from '../_agreement/Agreement.module.css';
import home from '../_customer/Customer.module.css';
import { useMember } from '../member-context';
import { useStaffNumbers } from './useStaffNumbers';

/** Home of staff (Part 9): one line for every page the rights of the staff role open, with how many wait there. */
export function StaffHome() {
  const { panelMenu, staffPanel: t } = useMessages();
  const member = useMember();
  const waiting = useStaffNumbers();
  const pages = menuOf(member).filter(({ rights }) => rights);
  const hints: Partial<Record<MenuWord, string>> = t.hints;
  return (
    <div className={home.page}>
      <section className={home.card} aria-label={t.homeTitle}>
        <div className={home.hero}>
          <div className={home.heroText}>
            <h2 className={home.heroTitle}>{t.homeTitle}</h2>
            <p className={home.heroSub}>{t.homeSub}</p>
          </div>
        </div>
        {pages.length === 0 ? (
          <Nothing icon={SECTION_ICON.tickets} title={t.nothing} sub={t.nothingSub} />
        ) : (
          <ul className={home.jobs}>
            {pages.map(({ href, icon, word }) => (
              <li key={href}>
                <Link href={href} className={home.job} prefetch={false}>
                  <span className={home.jobIcon}>
                    <Icon path={icon} size={21} strokeWidth={1.9} />
                  </span>
                  <span className={home.jobText}>
                    <b>{panelMenu[word]}</b>
                    <span>{hints[word]}</span>
                  </span>
                  {(waiting[word] ?? 0) > 0 ? <span className={agreement.count}>{waiting[word]}</span> : null}
                  <Icon path={ICON.chevronRight} size={18} className={home.go} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
