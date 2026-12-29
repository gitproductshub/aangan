'use client';

import { TICKET_CATEGORIES } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Chip, ChipGroup } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import lines from '../_admin/ControlLines.module.css';
import { AddButton, type Column, ControlCard, ControlTable, NameCell, useControlTable } from '../_admin/ControlTable';
import { MemberSearch, SearchHelp } from '../_admin/ListTools';
import { RoleAndCity } from '../_admin/MemberRows';
import members from '../_admin/Members.module.css';
import records from '../_admin/Records.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useRefresh } from '../_admin/useRefresh';
import enquiry from '../_enquiry/Enquiry.module.css';
import { useMember } from '../member-context';
import { TICKET_TONE } from '../_support/support-types';
import { AddTicket } from './AddTicket';
import { isLate, nameOf, type TeamLine, type TicketNumbers, type TicketView, whenOf } from './ticket-types';
import styles from './Tickets.module.css';

interface View {
  view: TicketView;
  /** What is typed, and what is searched: in every ticket he may see, open or done. */
  text: string;
  q: string;
  category: string;
  urgent: boolean;
  late: boolean;
  /** Super Admin: those of the test accounts instead of the real ones. */
  test: boolean;
  place: Place;
}
const START: View = { view: 'FREE', text: '', q: '', category: '', urgent: false, late: false, test: false, place: FIRST };
/** Coming back from one ticket shows the same list (this tab of the browser, this login). */
let kept: { id: string; view: View } | null = null;

/** The inbox of support (P7; Phase 9.3): what nobody has yet, his own, for a lead all of them, and what is done. Who waits longest stands on top. */
export function TicketsScreen({ add: addNow = false, show }: { /** "Ticket" of the Plus: its card is open. */ add?: boolean; /** The tab a card on Home asks for. */ show?: TicketView }) {
  const { messages } = usePreferences();
  const { tickets: t, support: s, admin: a } = messages;
  const member = useMember();
  const wide = useControlTable();
  const [view, setView] = useState<View>(() => (show ? { ...START, view: show } : kept?.id === member.id ? kept.view : { ...START, view: member.role === 'SUPER_ADMIN' ? 'ALL' : 'FREE' }));
  const [adding, setAdding] = useState(addNow);
  const [numbers, setNumbers] = useState<TicketNumbers | null>(null);
  useEffect(() => {
    kept = { id: member.id, view };
  }, [member.id, view]);
  const { test } = view;
  const load = useCallback(async () => {
    const res = await api<TicketNumbers>(`/tickets/numbers${test ? '?test=1' : ''}`);
    if (res.ok) setNumbers(res.data);
  }, [test]);
  useRefresh(load);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const { category, urgent, late, q } = view;
  const asked = new URLSearchParams({ view: q ? 'ANY' : view.view, ...(q && { q }), ...(category && { category }), ...(urgent && { urgent: '1' }), ...(late && { late: '1' }), ...(test && { test: '1' }) });
  const list = useList<TeamLine>(`/tickets?${asked}`, view.place, (place) => setView((v) => ({ ...v, place })));

  const tab = (value: TicketView, n: number | undefined) => (
    <button key={value} type="button" aria-pressed={!q && view.view === value} className={members.tab} onClick={() => change({ view: value, text: '', q: '', ...(value === 'DONE' && { late: false }) })}>
      {t.views[value]}
      {n === undefined ? null : <span className={members.tabCount}>{n}</span>}
    </button>
  );
  const seesAll = numbers?.seesAll ?? member.role === 'SUPER_ADMIN';
  const tabs = (
    <div role="group" aria-label={t.show} className={members.tabs}>
      {tab('FREE', numbers?.free)}
      {tab('MINE', numbers?.mine)}
      {seesAll ? tab('ALL', numbers?.all) : null}
      {seesAll ? tab('SENT', numbers?.sent) : null}
      {tab('DONE', undefined)}
    </div>
  );
  const tests = member.role === 'SUPER_ADMIN' ? (
    <button type="button" className={records.tests} aria-pressed={test} onClick={() => change({ test: !test })}>
      {messages.records.tests}
    </button>
  ) : null;
  const kinds = [{ value: '', label: t.allKinds }, ...TICKET_CATEGORIES.map((c) => ({ value: c, label: s.kinds[c] }))];
  const filters = (
    <div className={styles.filters}>
      <SelectBox className={styles.select} label={t.kind} text={kinds.find((k) => k.value === category)?.label ?? t.allKinds} value={category} options={kinds} onChange={(next) => change({ category: next })} />
      <ChipGroup label={t.priority}>
        <Chip selected={urgent} onClick={() => change({ urgent: !urgent })}>
          {t.priorities.URGENT}
        </Chip>
        {!q && view.view === 'DONE' ? null : (
          <Chip selected={late} onClick={() => change({ late: !late })}>
            {t.late}
          </Chip>
        )}
      </ChipGroup>
    </div>
  );
  const search = <MemberSearch text={view.text} q={q} label={messages.search.title} placeholder={t.search} paper className={wide ? styles.search : undefined} onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />;
  const add = <AddButton text={t.add} onClick={() => setAdding(true)} />;
  const narrowed = category !== '' || urgent || late;
  const empty = q ? { icon: SECTION_ICON.tickets, title: t.noneFound, sub: t.noneFoundSub } : narrowed ? { icon: SECTION_ICON.tickets, title: t.noneFilter } : { icon: SECTION_ICON.tickets, good: view.view === 'FREE' || view.view === 'ALL', title: t.none[view.view], sub: t.noneSub };
  const href = (l: TeamLine) => `/app/tickets/${l.id}`;
  const dialog = adding ? <AddTicket onClose={() => setAdding(false)} /> : null;

  if (wide) {
    const columns: Column<TeamLine>[] = [
      {
        label: t.from,
        width: 270,
        cell: (l) => (
          <Link href={href(l)} className={enquiry.cellLink}>
            <NameCell mark={initials(nameOf(messages, l))} name={nameOf(messages, l)} sub={l.member ? [messages.panel.role[l.member.role], l.member.city].filter(Boolean).join(', ') : t.sources[l.source]} />
          </Link>
        ),
      },
      {
        label: t.says,
        cell: (l) => (
          <div className={styles.says}>
            <b>{`${s.kinds[l.category]} · ${fill(s.number, { n: l.number })}`}</b>
            <span>{l.words}</span>
          </div>
        ),
      },
      {
        label: a.status,
        width: 170,
        cell: (l) => (
          <div className={styles.marks}>
            <Badge tone={TICKET_TONE[l.status]}>{t.states[l.status]}</Badge>
            {l.priority === 'URGENT' ? <Badge tone="bad">{t.priorities.URGENT}</Badge> : null}
            {l.sentTo ? <Badge tone="warn">{t.sentTo[l.sentTo]}</Badge> : null}
          </div>
        ),
      },
      { label: t.by, width: 190, cell: (l) => (l.dueAt ? <span className={isLate(l) ? styles.late : undefined}>{whenOf(l.dueAt)}</span> : t.answered) },
      { label: t.has, width: 160, cell: (l) => l.assigned ?? <span className={styles.nobody}>{t.nobody}</span> },
      {
        label: a.view,
        width: 70,
        cell: (l) => (
          <Link href={href(l)} className={enquiry.arrow} aria-label={`${a.view}: ${nameOf(messages, l)}`}>
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
          </Link>
        ),
      },
    ];
    return (
      <div className={styles.page}>
        <ControlCard head={tabs} right={<div className={styles.tools}>{search}{add}</div>}>
          <div className={styles.under}>
            <div className={styles.tools}>
              {filters}
              {tests}
            </div>
            <SearchHelp text={view.text} paper />
          </div>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
        {dialog}
      </div>
    );
  }
  return (
    <div className={styles.page}>
      {search}
      <SearchHelp text={view.text} paper />
      {tabs}
      {filters}
      {tests}
      <ControlLines
        list={list}
        add={add}
        line={(l) => ({
          mark: initials(nameOf(messages, l)),
          name: nameOf(messages, l),
          badge: l.priority === 'URGENT' ? { tone: 'bad', text: t.priorities.URGENT } : { tone: TICKET_TONE[l.status], text: t.states[l.status] },
          sub: l.member ? <RoleAndCity role={l.member.role} city={l.member.city} /> : <p className={lines.sub}>{t.sources[l.source]}</p>,
          third: <p className={styles.third}>{`${l.sentTo ? `${t.sentTo[l.sentTo]} · ` : ''}${s.kinds[l.category]}: ${l.words}`}</p>,
          alert: isLate(l) ? `${t.late}: ${whenOf(l.dueAt ?? '')}` : undefined,
          href: href(l),
        })}
        empty={empty}
      />
      {dialog}
    </div>
  );
}
