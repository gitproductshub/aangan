'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { BILL, FEE, PAPER, REPORT } from '../../../lib/page-icons';
import { ADD_ICON, SECTION_ICON } from '../../../lib/panel-nav';
import { AddText } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import agreement from '../_agreement/Agreement.module.css';
import { useAgreementNumbers } from '../_agreement/useAgreementNumbers';
import { useMember, usePageOff } from '../member-context';
import { useProjectSummary } from '../_projects/useProjects';
import { FORM_ICON } from '../_property/property-types';
import board from '../_board/Board.module.css';
import home from '../_customer/Customer.module.css';
import { CompanyBoard } from './CompanyBoard';

/** Home of a builder: the dashboard of the company once it has its name (Phase 6.9), then every page of the panel. */
export function BuilderHome() {
  const { agreement: papers, myCompany: company, myTeam: team, projects, lead, panel, sales, builderHome, builderReport, brokerPlan } = useMessages();
  const { team: place } = useMember();
  const { summary } = useProjectSummary();
  // The projects are switched off (Phase 10.5): the dashboard stays, without the card that adds one.
  const off = usePageOff('/app/projects');
  /** Agreements are of the owner alone (Phase 6.6). */
  const waiting = useAgreementNumbers(!place);
  const works = Boolean(summary?.company || place || off);
  // The company first; once it is there, its projects are the next thing to do.
  const [title, sub, href, start] = place?.role === 'SALES' ? [fill(team.homeTitle, { c: place.company ?? '' }), team.homeSub, '/app/projects', team.homeOpen] : works ? [...builderHome.pages, '/app/projects/add', projects.add] : [company.homeTitle, company.homeSub, '/app/company', company.homeStart];
  const rows = [
    ...(place ? [] : [['/app/company', SECTION_ICON.projects, company.title, company.homeHint] as const]),
    ['/app/projects', FORM_ICON.FLAT, projects.title, projects.homeHint] as const,
    ['/app/enquiries', SECTION_ICON.enquiries, panel.title.enquiries, lead.homeHint] as const,
    ['/app/visits', ADD_ICON.visit, lead.visits, lead.visitsHint] as const,
    ...(place ? [] : [['/app/agreements', PAPER, papers.pages.agreements[0] ?? '', papers.work.homeHint, waiting] as const, ['/app/brokers', FEE, sales.title, sales.homeHint] as const]),
    ...(place?.role === 'SALES' ? [] : [['/app/team', SECTION_ICON.customers, team.title, team.homeHint] as const, ['/app/reports', REPORT, builderReport.title, builderReport.homeHint] as const]),
    ...(place ? [] : [['/app/plan', BILL, brokerPlan.title, builderHome.plan] as const]),
  ];
  return (
    <div className={home.page}>
      {works ? <CompanyBoard papers={place ? null : waiting} /> : null}
      <section className={home.card} aria-label={title}>
        {off ? null : (
          <div className={home.hero} style={summary ? undefined : { visibility: 'hidden' }}>
            <div className={home.heroText}>
              <h2 className={home.heroTitle}>{title}</h2>
              <p className={home.heroSub}>{sub}</p>
            </div>
            <Link href={href!} className={control.add}>
              {place?.role === 'SALES' ? start : <AddText text={start!} />}
            </Link>
          </div>
        )}
        <ul className={`${home.jobs} ${board.work}`}>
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
