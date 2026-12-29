'use client';

import { COMPLAINT_KINDS } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { FACE, STAR } from '../../../lib/page-icons';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import lines from '../_admin/ControlLines.module.css';
import { type Column, ControlCard, ControlTable, NameCell, TICK, useControlTable } from '../_admin/ControlTable';
import members from '../_admin/Members.module.css';
import records from '../_admin/Records.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useRefresh } from '../_admin/useRefresh';
import enquiry from '../_enquiry/Enquiry.module.css';
import { useMember } from '../member-context';
import tickets from '../_tickets/Tickets.module.css';
import { aboutOf, type ComplaintLine, type ComplaintView, END_TONE, whatOf, whereOf } from './complaint-types';

const VIEWS: ComplaintView[] = ['OPEN', 'SENT', 'DONE'];
interface View {
  view: ComplaintView;
  kind: string;
  /** Super Admin: those of the test accounts instead of the real ones. */
  test: boolean;
  place: Place;
}
/** Coming back from one complaint shows the same list (this tab of the browser, this login). */
let kept: { id: string; view: View } | null = null;

/** The queue of the complaints (P7 "Complaint aur report"; Phase 9.9): what somebody says about whom, who waits longest on top. */
export function ComplaintsScreen() {
  const { messages, locale } = usePreferences();
  const { complaints: t, admin: a } = messages;
  const me = useMember();
  const wide = useControlTable();
  const [view, setView] = useState<View>(() => (kept?.id === me.id ? kept.view : { view: 'OPEN', kind: '', test: false, place: FIRST }));
  const [numbers, setNumbers] = useState<{ open: number; sent: number } | null>(null);
  useEffect(() => {
    kept = { id: me.id, view };
  }, [me.id, view]);
  const { test } = view;
  const load = useCallback(async () => {
    const res = await api<{ open: number; sent: number }>(`/complaints/numbers${test ? '?test=1' : ''}`);
    if (res.ok) setNumbers(res.data);
  }, [test]);
  useRefresh(load);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const list = useList<ComplaintLine>(`/complaints?${new URLSearchParams({ view: view.view, ...(view.kind && { kind: view.kind }), ...(test && { test: '1' }) })}`, view.place, (place) => setView((v) => ({ ...v, place })));

  const count: Partial<Record<ComplaintView, number>> = { OPEN: numbers?.open, SENT: numbers?.sent };
  const tabs = (
    <div role="group" aria-label={t.show} className={members.tabs}>
      {VIEWS.map((v) => (
        <button key={v} type="button" aria-pressed={view.view === v} className={members.tab} onClick={() => change({ view: v })}>
          {t.views[v]}
          {count[v] === undefined ? null : <span className={members.tabCount}>{count[v]}</span>}
        </button>
      ))}
    </div>
  );
  const tests = me.role === 'SUPER_ADMIN' ? (
    <button type="button" className={records.tests} aria-pressed={test} onClick={() => change({ test: !test })}>
      {messages.records.tests}
    </button>
  ) : null;
  const kinds = [{ value: '', label: t.allKinds }, ...COMPLAINT_KINDS.map((k) => ({ value: k as string, label: t.kinds[k] }))];
  const filter = <SelectBox className={wide ? undefined : tickets.select} label={t.what} text={kinds.find((k) => k.value === view.kind)?.label ?? t.allKinds} value={view.kind} options={kinds} onChange={(kind) => change({ kind })} />;
  const none = t.none[view.view];
  const empty = { icon: view.view === 'OPEN' ? TICK : SECTION_ICON.tickets, good: view.view === 'OPEN', title: view.kind ? t.noneKind : (none[0] ?? ''), sub: view.kind ? undefined : none[1] };
  const href = (c: ComplaintLine) => `/app/complaints/${c.id}`;
  /** The picture of the property, a star, or his letters. */
  const mark = (c: ComplaintLine) => (c.listing ? <Icon path={SECTION_ICON.home} size={20} strokeWidth={2} /> : c.kind === 'RATING' ? <Icon path={STAR} size={20} strokeWidth={2} /> : c.about ? initials(c.about.name) : <Icon path={FACE} size={20} strokeWidth={2} />);
  const more = (c: ComplaintLine) => (c.count > 1 ? fill(t.people, { n: c.count }) : null);
  const state = (c: ComplaintLine) => (c.outcome ? { tone: END_TONE[c.outcome], text: t.ends[c.outcome] } : undefined);

  if (wide) {
    const columns: Column<ComplaintLine>[] = [
      {
        label: t.about,
        width: 330,
        cell: (c) => (
          <Link href={href(c)} className={enquiry.cellLink} prefetch={false}>
            <NameCell mark={mark(c)} name={aboutOf(messages, locale, c)} sub={whereOf(messages, locale, c)} />
          </Link>
        ),
      },
      {
        label: t.said,
        cell: (c) => (
          <div className={tickets.says}>
            <b>{whatOf(messages, c)}</b>
            <span>{c.words ?? t.noWords}</span>
          </div>
        ),
      },
      { label: t.by, width: 200, cell: (c) => <NameCell mark={c.from ? initials(c.from.name) : <Icon path={FACE} size={18} strokeWidth={2} />} name={c.from?.name ?? t.noAccount} sub={more(c) ?? (c.from ? messages.panel.role[c.from.role] : undefined)} /> },
      { label: view.view === 'DONE' ? t.doneOn : t.since, width: 130, cell: (c) => dateText(c.doneAt ?? c.at) },
      ...(view.view === 'DONE' ? [{ label: t.what2, width: 170, cell: (c: ComplaintLine) => <Badge tone={state(c)?.tone ?? 'off'}>{state(c)?.text}</Badge> }] : []),
      {
        label: a.view,
        width: 70,
        cell: (c) => (
          <Link href={href(c)} className={enquiry.arrow} aria-label={`${a.view}: ${aboutOf(messages, locale, c)}`} prefetch={false}>
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
          </Link>
        ),
      },
    ];
    return (
      <div className={tickets.page}>
        <ControlCard head={tabs} right={<div className={tickets.tools}>{tests}{filter}</div>}>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      </div>
    );
  }
  return (
    <div className={tickets.page}>
      {tabs}
      <div className={tickets.filters}>{filter}</div>
      {tests}
      <ControlLines
        list={list}
        line={(c) => ({
          mark: mark(c),
          name: aboutOf(messages, locale, c),
          badge: state(c) ?? (c.count > 1 ? { tone: 'warn', text: fill(t.people, { n: c.count }) } : undefined),
          sub: <p className={lines.sub}>{[whatOf(messages, c), dateText(c.doneAt ?? c.at)].join(' · ')}</p>,
          third: c.words ? <p className={tickets.third}>{c.words}</p> : undefined,
          href: href(c),
        })}
        empty={empty}
      />
    </div>
  );
}
