'use client';

import { ENQUIRY_STATES, type EnquiryState } from '@aangan/validation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import { AddText, type Column, ControlCard, ControlTable, NameCell, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { MemberSearch } from '../_admin/ListTools';
import members from '../_admin/Members.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import customers from '../_customers/Customers.module.css';
import { AskedShops } from '../_enquiry/AskedShops';
import { isAhead, visitText } from '../_enquiry/enquiry-types';
import { useEnquiryNumbers } from '../_enquiry/useEnquiryNumbers';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { onlyLooks, useMember } from '../member-context';
import units from '../_projects/Units.module.css';
import { whoText } from '../_enquiry/enquiry-types';
import { type LeadLine, leadState } from './lead-types';
import styles from './Leads.module.css';
import { useLeadNumbers } from './useLeadNumbers';
import { usePeople, useProjectNames } from './useOnce';

interface View {
  /** FREE = nobody has them yet. */
  show: EnquiryState | 'FREE' | null;
  project: string;
  to: string;
  text: string;
  q: string;
  place: Place;
}
const ALL: View = { show: null, project: '', to: '', text: '', q: '', place: FIRST };
/** Coming back from one customer shows the same list (this tab of the browser, this login). */
let kept: { id: string; view: View } | null = null;

/** "Enquiries" of a builder's company (P2 "Lead aur sales"; Phase 6.5): who asked about which project, and who of the team looks after them. Sales has only his own. */
export function LeadsScreen({ forVisit = false, free = false }: { /** "Site visit" of the Plus: first tap for whom. */ forVisit?: boolean; /** From Home: only those that nobody looks after yet. */ free?: boolean }) {
  const { messages } = usePreferences();
  const { lead: t, enquiry: e } = messages;
  const member = useMember();
  /** One account: nobody to give a customer to, and nothing is written down by a team (Phase 7.3). */
  const alone = member.role === 'DEVELOPER';
  const sales = alone || onlyLooks(member);
  const wide = useControlTable();
  const [view, setView] = useState<View>(() => (free && !sales ? { ...ALL, show: 'FREE' } : kept?.id === member.id && !forVisit ? kept.view : ALL));
  useEffect(() => {
    kept = { id: member.id, view };
  }, [member.id, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const { show, project, to, q } = view;
  const numbers = useLeadNumbers(true);
  /** Of the company only the owner asks a shop. */
  const shops = <AskedShops numbers={useEnquiryNumbers(member.role === 'BUILDER' && !member.team && !forVisit)} />;
  const people = usePeople(!sales);
  const projects = useProjectNames();
  const asked = new URLSearchParams({ ...(show && (show === 'FREE' ? { free: '1' } : { status: show })), ...(project && { projectId: project }), ...(to && show !== 'FREE' && { to }), ...(q && { q }) });
  const list = useList<LeadLine>(`/builder/leads?${asked}`, view.place, (place) => setView((v) => ({ ...v, place })));
  const href = (l: LeadLine) => `/app/enquiries/${l.id}${forVisit ? '?visit=1' : ''}`;
  const name = (l: LeadLine) => whoText(l, e);
  const of = (l: LeadLine) => l.project.name ?? t.projectShut;

  const add = alone ? undefined : (
    <Link href="/app/enquiries/add" className={control.add}>
      <AddText text={t.add} />
    </Link>
  );
  const tab = (value: View['show'], label: string, n: number | undefined) => (
    <button key={label} type="button" aria-pressed={show === value} className={members.tab} onClick={() => change({ show: value })}>
      {label}
      {n === undefined ? null : <span className={members.tabCount}>{n}</span>}
    </button>
  );
  const tabs = (
    <div role="group" aria-label={messages.property.show} className={members.tabs}>
      {tab(null, messages.admin.all, numbers?.total)}
      {sales ? null : tab('FREE', t.free, numbers?.notGiven)}
      {ENQUIRY_STATES.map((s) => tab(s, e.states[s], numbers?.counts[s]))}
    </div>
  );
  const none = numbers?.total === 0;
  const search = <MemberSearch text={view.text} q={q} label={t.search} placeholder={t.search} book className={wide ? styles.search : undefined} onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />;
  const select = (label: string, all: string, value: string, options: { value: string; label: string }[], onChange: (value: string) => void) =>
    options.length < 2 ? null : <SelectBox className={styles.select} label={label} text={options.find((o) => o.value === value)?.label ?? all} value={value} options={[{ value: '', label: all }, ...options]} onChange={onChange} />;
  const selects = (
    <div className={styles.selects}>
      {select(t.project, t.allProjects, project, (projects ?? []).map((p) => ({ value: p.id, label: p.name ?? messages.project.noName })), (next) => change({ project: next }))}
      {show === 'FREE' ? null : select(t.with, t.allPeople, to, (people ?? []).map((p) => ({ value: p.id, label: p.name })), (next) => change({ to: next }))}
    </div>
  );
  const narrowed = show !== null || project !== '' || to !== '' || q !== '';
  const empty = narrowed
    ? {
        icon: SECTION_ICON.customers,
        title: show === 'FREE' ? t.freeNone : e.noInState,
        good: show === 'FREE',
        action: (
          <button type="button" className={find.goFind} onClick={() => change(ALL)}>
            {e.showAll}
          </button>
        ),
      }
    : { icon: SECTION_ICON.customers, title: alone ? t.alone.none : t.none, sub: alone ? t.alone.noneSub : sales ? t.noneSales : t.noneSub, action: add };
  const hint = forVisit ? (
    <p className={`${customers.card} ${customers.hint}`} role="note">
      {t.whoVisits}
    </p>
  ) : null;
  const status = (l: LeadLine) => {
    const { tone, text } = leadState(l, messages);
    return <Badge tone={tone}>{text}</Badge>;
  };

  if (wide) {
    const columns: Column<LeadLine>[] = [
      {
        label: messages.book.customer,
        cell: (l) => (
          <Link href={href(l)} className={enquiry.cellLink}>
            <NameCell mark={initials(l.name ?? '?')} name={name(l)} sub={l.broker ? fill(messages.sales.from, { n: l.broker }) : l.source === 'OWN' ? t.ownShort : undefined} />
          </Link>
        ),
      },
      { label: t.project, width: 210, cell: of },
      ...(sales ? [] : [{ label: t.with, width: 180, cell: (l: LeadLine) => l.to?.name ?? <Badge tone="warn">{t.free}</Badge> }]),
      { label: e.visitWord, width: 150, cell: (l) => (isAhead(l.visit) ? visitText(l.visit.at) : '—') },
      { label: messages.admin.status, width: 130, cell: status },
      { label: e.since, width: 110, cell: (l) => dateText(l.at) },
      {
        label: messages.admin.view,
        width: 70,
        cell: (l) => (
          <Link href={href(l)} className={enquiry.arrow} aria-label={`${messages.admin.view}: ${name(l)}`}>
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
          </Link>
        ),
      },
    ];
    return (
      <div className={customers.page}>
        {hint}
        {shops}
        <ControlCard
          head={tabs}
          right={
            <div className={customers.tools}>
              {none ? null : search}
              {none ? null : add}
            </div>
          }
        >
          {none ? null : selects}
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      </div>
    );
  }
  return (
    <div className={customers.page}>
      {hint}
      {shops}
      {tabs}
      {none ? null : search}
      {none ? null : selects}
      <ControlLines
        list={list}
        add={none ? undefined : add}
        empty={empty}
        line={(l) => ({
          mark: initials(l.name ?? '?'),
          name: name(l),
          badge: leadState(l, messages),
          sub: <p className={units.lineSub}>{l.broker ? `${of(l)} · ${fill(messages.sales.from, { n: l.broker })}` : of(l)}</p>,
          third: (
            <p className={units.lineSub}>
              {isAhead(l.visit) ? <b className={styles.when}>{visitText(l.visit.at)}</b> : dateText(l.at)}
              {sales ? null : l.to ? ` · ${fill(t.withOne, { n: l.to.name })}` : <span className={styles.nobody}>{` · ${t.free}`}</span>}
            </p>
          ),
          href: href(l),
        })}
      />
    </div>
  );
}
