'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { AddText } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { useProjectSummary } from '../_projects/useProjects';
import { FORM_ICON } from '../_property/property-types';
import home from '../_customer/Customer.module.css';

/** Home of a builder: every page of the panel that is built (Part 6); the dashboard on top comes at the end of the Part. */
export function BuilderHome() {
  const { myCompany: company, projects } = useMessages();
  const { summary } = useProjectSummary();
  // The company first; once it is there, its projects are the next thing to do.
  const [title, sub, href, start] = summary?.company ? [...projects.home, '/app/projects/add', projects.add] : [company.homeTitle, company.homeSub, '/app/company', company.homeStart];
  const rows = [
    ['/app/company', SECTION_ICON.projects, company.title, company.homeHint],
    ['/app/projects', FORM_ICON.FLAT, projects.title, projects.homeHint],
  ] as const;
  return (
    <div className={home.page}>
      <section className={home.card} aria-label={title}>
        <div className={home.hero} style={summary ? undefined : { visibility: 'hidden' }}>
          <div className={home.heroText}>
            <h2 className={home.heroTitle}>{title}</h2>
            <p className={home.heroSub}>{sub}</p>
          </div>
          <Link href={href!} className={control.add}>
            <AddText text={start!} />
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
