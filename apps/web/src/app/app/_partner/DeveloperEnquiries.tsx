'use client';

import { ENQUIRY_STATES, type EnquiryState, type PartnerKind } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Badge, Chip, ChipGroup } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import { type Column, ControlCard, ControlTable, ControlTabs, NameCell, useControlTable } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import customers from '../_customers/Customers.module.css';
import { LAND_ICON } from '../_developer/land-types';
import { RUPEE } from '../_developer/money-types';
import { STATE_TONE } from '../_enquiry/enquiry-types';
import enquiry from '../_enquiry/Enquiry.module.css';
import { LeadsScreen } from '../_leads/LeadsScreen';
import { useLeadNumbers } from '../_leads/useLeadNumbers';
import units from '../_projects/Units.module.css';
import styles from './Partner.module.css';
import { detailsText, type PartnerLine } from './partner-types';

export const ENQUIRIES_OF = ['buyers', 'investors', 'owners'] as const;
export type EnquiriesOf = (typeof ENQUIRIES_OF)[number];
const KIND: Record<Exclude<EnquiriesOf, 'buyers'>, PartnerKind> = { investors: 'INVEST', owners: 'LAND' };

/** All who asked a developer, one kind of people beside the other (P3; Phase 7.7): buyers of his projects, investors, owners of land. */
export function DeveloperEnquiries({ of, forVisit }: { of: EnquiriesOf; forVisit: boolean }) {
  const { messages } = usePreferences();
  const t = messages.partner;
  const router = useRouter();
  const numbers = useLeadNumbers(true);
  const waits: Record<EnquiriesOf, number | undefined> = { buyers: numbers?.waiting, investors: numbers?.others?.INVEST, owners: numbers?.others?.LAND };
  return (
    <div className={customers.page}>
      <div className={styles.tabs}>
        <ControlTabs label={t.which} value={of} options={ENQUIRIES_OF.map((value) => ({ value, label: waits[value] ? `${t.tabs[value]} (${waits[value]})` : t.tabs[value] }))} onChange={(next: EnquiriesOf) => next !== of && router.push(next === 'buyers' ? '/app/enquiries' : `/app/enquiries?of=${next}`)} />
      </div>
      {of === 'buyers' ? <LeadsScreen key={String(forVisit)} forVisit={forVisit} /> : <PartnersList key={of} kind={KIND[of]} />}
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
