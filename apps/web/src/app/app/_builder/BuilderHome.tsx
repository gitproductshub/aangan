'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { AddText } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import home from '../_customer/Customer.module.css';

/** Home of a builder: every page of the panel that is built (Part 6); the dashboard on top comes at the end of the Part. */
export function BuilderHome() {
  const { myCompany: company } = useMessages();
  const rows = [['/app/company', SECTION_ICON.projects, company.title, company.homeHint]] as const;
  return (
    <div className={home.page}>
      <section className={home.card} aria-label={company.homeTitle}>
        <div className={home.hero}>
          <div className={home.heroText}>
            <h2 className={home.heroTitle}>{company.homeTitle}</h2>
            <p className={home.heroSub}>{company.homeSub}</p>
          </div>
          <Link href="/app/company" className={control.add}>
            <AddText text={company.homeStart} />
          </Link>
        </div>
        <ul className={home.jobs}>
          {rows.map(([href, icon, name, hint]) => (
            <li key={href}>
              <Link href={href} className={home.job}>
                <span className={home.jobIcon}>
                  <Icon path={icon} size={21} strokeWidth={1.9} />
                </span>
                <span className={home.jobText}>
                  <b>{name}</b>
                  <span>{hint}</span>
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
