'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { AddText } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { useRefresh } from '../_admin/useRefresh';
import board from '../_board/Board.module.css';
import type { Company } from '../_builder/MyCompany';
import home from '../_customer/Customer.module.css';
import { LAND_ICON } from './land-types';

/** Home of a developer (P3; Phase 7.1): the company first, then every page of the panel that is there. The dashboard comes on top of it in Phase 7.9. */
export function DeveloperHome() {
  const { myCompany: company, projects, lands, developerHome: t } = useMessages();
  const [own, setOwn] = useState<Pick<Company, 'publicId' | 'name'> | null>(null);
  useRefresh(
    useCallback(async () => {
      const res = await api<Company>('/builder/company');
      if (res.ok) setOwn(res.data);
    }, []),
  );
  const open = own?.publicId ?? null;
  const rows = [
    ['/app/company', SECTION_ICON.projects, company.title, company.homeHint],
    ['/app/projects', SECTION_ICON.projects, projects.title, projects.developer.homeHint],
    ['/app/land', LAND_ICON, lands.title, lands.homeHint],
  ] as const;
  return (
    <div className={home.page}>
      <section className={home.card} aria-label={t.title}>
        <div className={home.hero} style={own ? undefined : { visibility: 'hidden' }}>
          <div className={home.heroText}>
            <h2 className={home.heroTitle}>{open ? own?.name : company.homeTitle}</h2>
            <p className={home.heroSub}>{open ? company.open : t.start}</p>
          </div>
          <Link href={open ? `/builders/${open}` : '/app/company'} prefetch={false} className={control.add}>
            {open ? company.openSee : <AddText text={company.homeStart} />}
          </Link>
        </div>
        <ul className={`${home.jobs} ${board.work}`}>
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
