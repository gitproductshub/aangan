'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { mayLook } from '../../../lib/look';
import { menuOf } from '../../../lib/panel-menu';
import { Nothing } from '../_admin/ControlTable';
import home from '../_customer/Customer.module.css';
import { useMember } from '../member-context';

const LOCK = 'M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM8 11V7a4 4 0 0 1 8 0v4M12 15v2';

/** Home while staff look (Phase 9.6): the pages that open. His real Home has numbers of enquiries, deals and customers, and those are private. */
export function LookHome() {
  const { panelMenu, look: t } = useMessages();
  const member = useMember();
  const pages = menuOf(member).filter(({ href }) => mayLook(href, member.look));
  const [title, sub] = member.look?.private ? t.privateHome : t.home;
  return (
    <div className={home.page}>
      <section className={home.card} aria-label={title}>
        <div className={home.hero}>
          <div className={home.heroText}>
            <h2 className={home.heroTitle}>{title}</h2>
            <p className={home.heroSub}>{sub}</p>
          </div>
        </div>
        <ul className={home.jobs} aria-label={t.pages}>
          {pages.map(({ href, icon, word }) => (
            <li key={href}>
              <Link href={href} className={home.job} prefetch={false}>
                <span className={home.jobIcon}>
                  <Icon path={icon} size={21} strokeWidth={1.9} />
                </span>
                <span className={home.jobText}>
                  <b>{panelMenu[word]}</b>
                </span>
                <Icon path={ICON.chevronRight} size={18} className={home.go} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** A page that belongs to the member alone. */
export function LookShut() {
  const { look: t } = useMessages();
  return (
    <div className={home.page}>
      <section className={home.card}>
        <Nothing icon={LOCK} title={t.shut[0] ?? ''} sub={t.shut[1]} />
      </section>
    </div>
  );
}
