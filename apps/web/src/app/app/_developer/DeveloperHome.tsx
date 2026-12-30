'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { BILL, FEE, HEART, PAPER, REPORT, SEARCH } from '../../../lib/page-icons';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { AddText } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { FILTER } from '../_admin/ListTools';
import { useRefresh } from '../_admin/useRefresh';
import agreementStyles from '../_agreement/Agreement.module.css';
import { useAgreementNumbers } from '../_agreement/useAgreementNumbers';
import board from '../_board/Board.module.css';
import type { Company } from '../_builder/MyCompany';
import home from '../_customer/Customer.module.css';
import { useLeadNumbers } from '../_leads/useLeadNumbers';
import { usePageOff } from '../member-context';
import { DeveloperBoard } from './DeveloperBoard';
import { LAND_ICON } from './land-types';

/** Home of a developer (P3; Phase 7.1): the company first, then every page of the panel that is there. On top of it the dashboard, once the company has its name (Phase 7.9). */
export function DeveloperHome() {
  const { myCompany: company, projects, lands, developerHome: t, panel, brokerReport, brokerPlan, builderHome, sales } = useMessages();
  const papers = useAgreementNumbers();
  const waits = useLeadNumbers(true);
  const asked = waits ? waits.waiting + Object.values(waits.others ?? {}).reduce((a, b) => a + b, 0) : 0;
  // His public page is switched off (Phase 10.5): nothing is known of the company, the dashboard stays.
  const off = usePageOff('/app/company');
  const [own, setOwn] = useState<Pick<Company, 'publicId' | 'name'> | null>(null);
  useRefresh(
    useCallback(async () => {
      if (off) return;
      const res = await api<Company>('/builder/company');
      if (res.ok) setOwn(res.data);
    }, [off]),
  );
  const open = own?.publicId ?? null;
  const rows = [
    ['/app/company', SECTION_ICON.projects, company.title, company.homeHint],
    ['/app/projects', SECTION_ICON.projects, projects.title, projects.developer.homeHint],
    ['/app/enquiries', SECTION_ICON.enquiries, panel.title.enquiries, t.askedHint, asked],
    ['/app/land', LAND_ICON, lands.title, lands.homeHint],
    ['/app/listings', SECTION_ICON.home, ...t.sell],
    ['/app/find', SEARCH, ...t.find],
    ['/app/requirements', FILTER, ...t.needs],
    ['/app/saved', HEART, ...t.saved],
    ['/app/agreements', PAPER, t.agreements[0], t.agreements[1], papers],
    ['/app/brokers', FEE, sales.title, t.brokers],
    ['/app/reports', REPORT, brokerReport.title, t.reports],
    ['/app/plan', BILL, brokerPlan.title, builderHome.plan],
  ] as [href: string, icon: string, name: string, hint: string, waits?: number][];
  return (
    <div className={home.page}>
      {open || off ? <DeveloperBoard waits={waits} /> : null}
      <section className={home.card} aria-label={t.title}>
        {off ? null : (
          <div className={home.hero} style={own ? undefined : { visibility: 'hidden' }}>
            <div className={home.heroText}>
              <h2 className={home.heroTitle}>{open ? own?.name : company.homeTitle}</h2>
              <p className={home.heroSub}>{open ? company.open : t.start}</p>
            </div>
            <Link href={open ? `/builders/${open}` : '/app/company'} prefetch={false} className={control.add}>
              {open ? company.openSee : <AddText text={company.homeStart} />}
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
                {n > 0 ? <span className={agreementStyles.count}>{n}</span> : null}
                <Icon path={ICON.chevronRight} size={18} className={home.go} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
