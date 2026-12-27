'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { ADD_ICON, SECTION_ICON } from '../../../lib/panel-nav';
import { AddText } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { PAPER } from '../_agreement/AgreementsScreen';
import agreement from '../_agreement/Agreement.module.css';
import { useAgreementNumbers } from '../_agreement/useAgreementNumbers';
import { useMember } from '../member-context';
import { useProjectSummary } from '../_projects/useProjects';
import { FEE } from '../_sales/BrokersScreen';
import { FORM_ICON } from '../_property/property-types';
import home from '../_customer/Customer.module.css';

/** Home of a builder: every page of the panel that is built (Part 6); the dashboard on top comes at the end of the Part. */
export function BuilderHome() {
  const { agreement: papers, myCompany: company, myTeam: team, projects, lead, panel, sales } = useMessages();
  const { team: place } = useMember();
  const { summary } = useProjectSummary();
  /** Agreements are of the owner alone (Phase 6.6). */
  const waiting = useAgreementNumbers(!place);
  // The company first; once it is there, its projects are the next thing to do.
  const [title, sub, href, start] = place?.role === 'SALES' ? [fill(team.homeTitle, { c: place.company ?? '' }), team.homeSub, '/app/projects', team.homeOpen] : summary?.company || place ? [...projects.home, '/app/projects/add', projects.add] : [company.homeTitle, company.homeSub, '/app/company', company.homeStart];
  const rows = [
    ...(place ? [] : [['/app/company', SECTION_ICON.projects, company.title, company.homeHint] as const]),
    ['/app/projects', FORM_ICON.FLAT, projects.title, projects.homeHint] as const,
    ['/app/enquiries', SECTION_ICON.enquiries, panel.title.enquiries, lead.homeHint] as const,
    ['/app/visits', ADD_ICON.visit, lead.visits, lead.visitsHint] as const,
    ...(place ? [] : [['/app/agreements', PAPER, papers.pages.agreements[0] ?? '', papers.share.homeHint, waiting] as const, ['/app/brokers', FEE, sales.title, sales.homeHint] as const]),
    ...(place?.role === 'SALES' ? [] : [['/app/team', SECTION_ICON.customers, team.title, team.homeHint] as const]),
  ];
  return (
    <div className={home.page}>
      <section className={home.card} aria-label={title}>
        <div className={home.hero} style={summary ? undefined : { visibility: 'hidden' }}>
          <div className={home.heroText}>
            <h2 className={home.heroTitle}>{title}</h2>
            <p className={home.heroSub}>{sub}</p>
          </div>
          <Link href={href!} className={control.add}>
            {place?.role === 'SALES' ? start : <AddText text={start!} />}
          </Link>
        </div>
        <ul className={home.jobs}>
          {rows.map(([href, icon, name, hint, n = 0]) => (
            <li key={href}>
              <Link href={href} className={home.job}>
                <span className={home.jobIcon}>
                  <Icon path={icon} size={21} strokeWidth={1.9} />
                </span>
                <span className={home.jobText}>
                  <b>{name}</b>
                  <span>{hint}</span>
                </span>
                {n > 0 ? <span className={agreement.count}>{n}</span> : null}
                <Icon path={ICON.chevronRight} size={18} className={home.go} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
