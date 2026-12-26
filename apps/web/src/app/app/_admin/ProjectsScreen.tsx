'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { kindsText, placeText } from '../../../components/project/project-look';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { PROJECT_TONE } from '../_projects/project-types';
import { useMember } from '../member-context';
import queue from './Approvals.module.css';
import { type Column, ControlCard, ControlTable, NameCell, Nothing, TICK, useControlTable } from './ControlTable';
import look from './Listings.module.css';
import { LateChip, MemberSearch, SearchHelp } from './ListTools';
import { whenText } from './member-types';
import members from './Members.module.css';
import { type AdminProjectLine, type ProjectNumbers, SENT_PROJECTS } from './project-types';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

type Show = (typeof SENT_PROJECTS)[number] | null;
interface View {
  show: Show;
  late: boolean;
  text: string;
  q: string;
  place: Place;
}
/** Coming back from one project shows the same list (this tab, this login, this address). */
let kept: { key: string; view: View } | null = null;

const Mark = ({ project: p, size = 20 }: { project: AdminProjectLine; size?: number }) => (p.cover ? <img src={p.cover} alt="" loading="lazy" className={look.photo} /> : <Icon path={SECTION_ICON.projects} size={size} />);

function State({ project: p }: { project: AdminProjectLine }) {
  const { listings } = usePreferences().messages;
  return (
    <Badge tone={PROJECT_TONE[p.status]} className={look.state}>
      {listings.state[p.status]}
    </Badge>
  );
}

/** Projects as lines: the phone list, and the test projects of "Switch panel". */
export function ProjectLines({ projects }: { projects: AdminProjectLine[] }) {
  const { messages, locale } = usePreferences();
  const { project: words } = messages;
  return (
    <ul className={members.lines}>
      {projects.map((p) => (
        <li key={p.id}>
          <Link href={`/app/projects/${p.id}`} prefetch={false} className={members.line}>
            <span className={`${members.avatar} ${members.square}`} aria-hidden="true">
              <Mark project={p} size={22} />
            </span>
            <span className={members.whoText}>
              <span className={look.top}>
                <span className={members.lineName}>{p.name ?? words.noName}</span>
                <State project={p} />
              </span>
              <span className={look.where}>{placeText(p, locale)}</span>
              <span className={look.bottom}>
                <b>{p.owner.company}</b>
              </span>
            </span>
            <span className={members.go}>
              <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Super Admin > Projects (P1 "Listing approval queue"; Phase 6.2): those that wait and all others, like the Listings page; the decision is on the page of the project. */
export function AdminProjects({ show: first, late: onlyLate }: { show: Show; late: boolean }) {
  const { messages, locale } = usePreferences();
  const { projects: t, project: words, listings } = messages;
  const wide = useControlTable();
  const key = `${useMember().id} ${first} ${onlyLate}`;
  const [view, setView] = useState<View>(() => (kept?.key === key ? kept.view : { show: first, late: onlyLate, text: '', q: '', place: FIRST }));
  useEffect(() => {
    kept = { key, view };
  }, [key, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const [numbers, setNumbers] = useState<ProjectNumbers | null>(null);
  useRefresh(
    useCallback(async () => {
      const res = await api<ProjectNumbers>('/admin/projects/numbers');
      if (res.ok) setNumbers(res.data);
    }, []),
  );
  const { show, late, q } = view;
  const params = new URLSearchParams({ ...(show && { status: show }), ...(late && { late: '1' }), ...(q && { q }) }).toString();
  const list = useList<AdminProjectLine>(`/admin/projects${params ? `?${params}` : ''}`, view.place, (place) => setView((v) => ({ ...v, place })));
  const rows = list.items ?? [];

  const tab = (value: Show, label: string, n: number | undefined) => (
    <button key={label} type="button" aria-pressed={show === value} className={members.tab} onClick={() => change({ show: value, late: false })}>
      {label}
      {n === undefined ? null : <span className={members.tabCount}>{n}</span>}
    </button>
  );
  const tabs = (
    <div role="group" aria-label={listings.how} className={members.tabs}>
      {tab(null, messages.admin.all, numbers?.total)}
      {SENT_PROJECTS.map((s) => tab(s, listings.state[s], numbers?.counts[s]))}
    </div>
  );
  const search = <MemberSearch text={view.text} q={q} label={messages.search.title} placeholder={t.admin.searchPh} className={wide ? look.search : undefined} onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />;
  const filters = late ? (
    <div className={look.chips}>
      <LateChip onClear={() => change({ late: false })} />
    </div>
  ) : null;
  const empty = show === 'WAITING' && !q && !late ? { icon: TICK, good: true, title: t.admin.noneWaiting, sub: listings.noneWaitingSub } : { icon: SECTION_ICON.projects, title: numbers?.total === 0 ? t.admin.noneYet : t.admin.none, sub: numbers?.total === 0 ? undefined : listings.noneSub };
  const open = (p: AdminProjectLine) => (p.status === 'WAITING' ? messages.admin.review : messages.admin.view);
  const columns: Column<AdminProjectLine>[] = [
    { label: t.admin.one, cell: (p) => <NameCell square mark={<Mark project={p} />} name={p.name ?? words.noName} sub={placeText(p, locale)} /> },
    {
      label: t.admin.company,
      width: 230,
      cell: (p) => (
        <>
          <p className={look.strong}>{p.owner.company ?? '—'}</p>
          <p className={members.whoMail}>{p.owner.fullName}</p>
        </>
      ),
    },
    { label: t.fields.kinds, width: 170, cell: (p) => kindsText(p.kinds, words) },
    { label: messages.admin.status, width: 140, cell: (p) => <State project={p} /> },
    { label: listings.since, width: 150, cell: (p) => (p.sentAt ? whenText(messages.admin, p.sentAt) : '—') },
  ];
  if (wide) {
    return (
      <ControlCard head={tabs} right={search}>
        <SearchHelp text={view.text} />
        {filters}
        <ControlTable
          list={list}
          columns={columns}
          empty={empty}
          action={{
            label: messages.admin.action,
            width: 130,
            cell: (p) => (
              <Link href={`/app/projects/${p.id}`} prefetch={false} className={`${members.open} ${look.openLink} ${p.status === 'WAITING' ? members.review : ''}`} aria-label={`${open(p)}: ${p.name ?? words.noName}`}>
                {open(p)}
              </Link>
            ),
          }}
        />
      </ControlCard>
    );
  }
  return (
    <div className={members.page}>
      <div className={members.panel}>
        <div className={members.tools}>
          {tabs}
          {search}
          <SearchHelp text={view.text} />
          {filters}
        </div>
        {!list.items ? (
          <div className={members.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}</div>
        ) : rows.length === 0 ? (
          <div className={look.empty}>
            <Nothing {...empty} />
          </div>
        ) : (
          <>
            <div className={queue.bar}>
              <p className={queue.showing}>{fill(messages.pagination.showing, { a: list.pager.from, b: list.pager.to, n: list.total })}</p>
            </div>
            <ProjectLines projects={rows} />
            <div className={members.foot}>
              <ListFooter {...list.pager} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
