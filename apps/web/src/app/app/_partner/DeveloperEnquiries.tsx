'use client';

import { ENQUIRY_STATES, type EnquiryState, type PartnerKind } from '@aangan/validation';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Chip, ChipGroup } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import { type Column, ControlCard, ControlTable, NameCell, useControlTable } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import customers from '../_customers/Customers.module.css';
import { LAND_ICON } from '../_developer/land-types';
import { RUPEE } from '../_developer/money-types';
import { EnquiriesScreen } from '../_enquiry/EnquiriesScreen';
import { STATE_TONE } from '../_enquiry/enquiry-types';
import enquiry from '../_enquiry/Enquiry.module.css';
import { LeadsScreen } from '../_leads/LeadsScreen';
import { useLeadNumbers } from '../_leads/useLeadNumbers';
import { Doors } from '../_locker/DoorsCard';
import units from '../_projects/Units.module.css';
import styles from './Partner.module.css';
import { detailsText, type PartnerLine } from './partner-types';

export const ENQUIRIES_OF = ['buyers', 'investors', 'owners', 'land', 'papers', 'asked'] as const;
export type EnquiriesOf = (typeof ENQUIRIES_OF)[number];
const KIND: Partial<Record<EnquiriesOf, PartnerKind>> = { investors: 'INVEST', owners: 'LAND' };

/** All who asked a developer, one kind of people beside the other (P3; Phase 7.7, 7.8): buyers of his projects, investors, owners of land, who wants the land he sells, who wants to see papers; and what he asked himself. */
export function DeveloperEnquiries({ of, forVisit, property }: { of: EnquiriesOf; forVisit: boolean; property: string | null }) {
  const { messages } = usePreferences();
  const t = messages.partner;
  const numbers = useLeadNumbers(true);
  const waits: Record<EnquiriesOf, number | undefined> = { buyers: numbers?.waiting, investors: numbers?.others?.INVEST, owners: numbers?.others?.LAND, land: numbers?.others?.SALE, papers: numbers?.others?.PAPERS, asked: numbers?.others?.ASKED };
  const kind = KIND[of];
  return (
    <div className={customers.page}>
      <nav className={styles.tabs} aria-label={t.which}>
        {ENQUIRIES_OF.map((value) => (
          <Link key={value} href={value === 'buyers' ? '/app/enquiries' : `/app/enquiries?of=${value}`} className={styles.tab} aria-current={value === of ? 'page' : undefined}>
            {t.tabs[value]}
            {waits[value] ? ' ' : null}
            {waits[value] ? <span className={styles.waits}>{waits[value]}</span> : null}
          </Link>
        ))}
      </nav>
      {kind ? <PartnersList key={of} kind={kind} /> : of === 'buyers' ? <LeadsScreen key={String(forVisit)} forVisit={forVisit} /> : of === 'papers' ? <Doors path="/developer/locker/doors" head={null} all /> : <EnquiriesScreen key={`${of} ${property}`} property={property} only={of === 'land' ? 'in' : 'out'} />}
    </div>
  );
}

function PartnersList({ kind }: { kind: PartnerKind }) {
  const { messages } = usePreferences();
  const { partner: t, enquiry: e } = messages;
  const wide = useControlTable();
  const [status, setStatus] = useState<EnquiryState | null>(null);
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<PartnerLine>(`/developer/partners?kind=${kind}${status ? `&status=${status}` : ''}`, place, setPlace);
  const name = (p: PartnerLine) => p.name ?? e.away;
  const href = (p: PartnerLine) => `/app/enquiries/partner/${p.id}`;
  const state = (p: PartnerLine) => (p.fresh ? ({ tone: 'warn', text: e.fresh } as const) : { tone: STATE_TONE[p.status], text: e.states[p.status] });
  const who = (p: PartnerLine) => [messages.panel.role[p.role], p.city].filter(Boolean).join(' · ');
  const said = (p: PartnerLine) => detailsText(p.details, messages);
  const about = (p: PartnerLine) => p.project?.name ?? null;
  const choose = (next: EnquiryState | null) => {
    setStatus(next);
    setPlace(FIRST);
  };
  const [title, sub] = t.empty[kind];
  const empty = status
    ? {
        icon: SECTION_ICON.enquiries,
        title: e.noInState,
        action: (
          <button type="button" className={styles.all} onClick={() => choose(null)}>
            {e.showAll}
          </button>
        ),
      }
    : { icon: kind === 'INVEST' ? RUPEE : LAND_ICON, title: title ?? '', sub };
  const chips = (
    <ChipGroup label={e.status}>
      {[null, ...ENQUIRY_STATES].map((s) => (
        <Chip key={s ?? 'all'} selected={status === s} onClick={() => choose(s)}>
          {s ? e.states[s] : e.all}
        </Chip>
      ))}
    </ChipGroup>
  );
  if (!wide)
    return (
      <>
        {chips}
        <ControlLines
          list={list}
          empty={empty}
          line={(p) => ({ mark: initials(p.name ?? '?'), name: name(p), badge: state(p), sub: <p className={units.lineSub}>{[said(p), about(p)].filter(Boolean).join(' · ') || who(p)}</p>, third: <p className={units.lineSub}>{dateText(p.at)}</p>, href: href(p) })}
        />
      </>
    );
  const columns: Column<PartnerLine>[] = [
    {
      label: t.person[kind],
      cell: (p) => (
        <Link href={href(p)} className={enquiry.cellLink}>
          <NameCell mark={initials(p.name ?? '?')} name={name(p)} sub={who(p)} />
        </Link>
      ),
    },
    ...(kind === 'INVEST' ? [{ label: messages.locker.project, width: 230, cell: (p: PartnerLine) => about(p) ?? '—' }] : []),
    { label: kind === 'INVEST' ? t.amountShort : t.land, width: kind === 'INVEST' ? 150 : 280, cell: (p) => said(p) ?? '—' },
    { label: messages.admin.status, width: 140, cell: (p) => <Badge tone={state(p).tone}>{state(p).text}</Badge> },
    { label: e.since, width: 120, cell: (p) => dateText(p.at) },
    {
      label: messages.admin.view,
      width: 70,
      cell: (p) => (
        <Link href={href(p)} className={enquiry.arrow} aria-label={`${messages.admin.view}: ${name(p)}`}>
          <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
        </Link>
      ),
    },
  ];
  return (
    <ControlCard head={chips}>
      <ControlTable list={list} columns={columns} empty={empty} />
    </ControlCard>
  );
}
