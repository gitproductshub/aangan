'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import { type Column, ControlCard, ControlTable, NameCell, useControlTable } from '../_admin/ControlTable';
import { MemberSearch, SearchHelp } from '../_admin/ListTools';
import { flagTexts, joinedText, MEMBER_ROLES, type MemberRole, stateLabel, STATE_TONE } from '../_admin/member-types';
import { RoleAndCity } from '../_admin/MemberRows';
import { FIRST, type Place, useList } from '../_admin/useList';
import enquiry from '../_enquiry/Enquiry.module.css';
import { useMember } from '../member-context';
import tickets from '../_tickets/Tickets.module.css';
import styles from './Care.module.css';
import type { CareLine } from './care-types';

const STATES = ['ACTIVE', 'DEMO', 'DEMO_EXPIRED', 'PENDING', 'SUSPENDED', 'BLOCKED'] as const;
interface View {
  text: string;
  q: string;
  role: string;
  status: string;
  place: Place;
}
/** Coming back from one member shows the same list (this tab of the browser, this login). */
let kept: { id: string; view: View } | null = null;

/** Members, for support (P7 "Member dhundho"; Phase 9.5): somebody is on the phone, so the search leads. Phone and email are short here. */
export function CareScreen() {
  const { messages, locale } = usePreferences();
  const { care: t, admin: a } = messages;
  const me = useMember();
  const wide = useControlTable();
  const [view, setView] = useState<View>(() => (kept?.id === me.id ? kept.view : { text: '', q: '', role: '', status: '', place: FIRST }));
  useEffect(() => {
    kept = { id: me.id, view };
  }, [me.id, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const { q, role, status } = view;
  const list = useList<CareLine>(`/care/members?${new URLSearchParams({ ...(q && { q }), ...(role && { role }), ...(status && { status }) })}`, view.place, (place) => setView((v) => ({ ...v, place })));

  const search = <MemberSearch text={view.text} q={q} placeholder={wide ? t.search : t.searchShort} paper className={styles.search} autoFocus={wide} onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />;
  const roles = [{ value: '', label: t.allRoles }, ...MEMBER_ROLES.map((r: MemberRole) => ({ value: r, label: messages.panel.role[r] }))];
  const states = [{ value: '', label: t.allStates }, ...STATES.map((s) => ({ value: s, label: a.state[s] }))];
  const pick = (label: string, value: string, options: { value: string; label: string }[], onChange: (next: string) => void) => <SelectBox className={styles.select} label={label} text={options.find((o) => o.value === value)?.label ?? ''} value={value} options={options} onChange={onChange} />;
  const filters = (
    <div className={styles.filters}>
      {pick(a.role, role, roles, (next) => change({ role: next }))}
      {pick(a.status, status, states, (next) => change({ status: next }))}
    </div>
  );
  const empty = { icon: SECTION_ICON.members, title: t.none, sub: t.noneSub };
  const href = (m: CareLine) => `/app/members/${m.id}`;
  const state = (m: CareLine) => ({ tone: STATE_TONE[m.status], text: stateLabel(a, m, locale) });
  /** His shop when he has one: that is how he says who he is. */
  const under = (m: CareLine) => m.business ?? m.email;

  if (wide) {
    const columns: Column<CareLine>[] = [
      {
        label: a.member,
        cell: (m) => (
          <Link href={href(m)} className={enquiry.cellLink} prefetch={false}>
            <NameCell mark={initials(m.fullName)} name={m.fullName} sub={under(m)} />
          </Link>
        ),
      },
      { label: t.phone, width: 160, cell: (m) => <span className={styles.number}>{m.phone ?? '—'}</span> },
      { label: a.role, width: 210, cell: (m) => <RoleAndCity role={m.role} city={m.city} /> },
      { label: a.status, width: 190, cell: (m) => <Badge tone={state(m).tone}>{state(m).text}</Badge> },
      { label: a.joinedLabel, width: 130, cell: (m) => joinedText(a, m.createdAt) },
      {
        label: a.view,
        width: 70,
        cell: (m) => (
          <Link href={href(m)} className={enquiry.arrow} aria-label={`${a.view}: ${m.fullName}`} prefetch={false}>
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
          </Link>
        ),
      },
    ];
    return (
      <div className={tickets.page}>
        <ControlCard head={<div className={styles.top}>{search}{filters}</div>}>
          <SearchHelp text={view.text} paper />
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      </div>
    );
  }
  return (
    <div className={tickets.page}>
      {search}
      <SearchHelp text={view.text} paper />
      {filters}
      <ControlLines
        list={list}
        line={(m) => ({
          mark: initials(m.fullName),
          name: m.fullName,
          badge: state(m),
          sub: <RoleAndCity role={m.role} city={m.city} />,
          third: <p className={tickets.third}>{[m.phone, under(m)].filter(Boolean).join(' · ')}</p>,
          alert: flagTexts(a, m.flags, true)[0],
          href: href(m),
        })}
        empty={empty}
      />
    </div>
  );
}
