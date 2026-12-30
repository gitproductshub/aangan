'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { PAPER } from '../../../lib/page-icons';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { CityCell, type Column, ControlCard, ControlTable, ControlTabs, NameCell, RowButton, TICK, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { type ClosedAccount, type DataAsk, DELETION_TABS, type DeletionTab, type TakenListing } from './control-types';
import { Fact, InfoCard, type State, StateLine } from './InfoCard';
import { RoleAndCity } from './MemberRows';
import { days, type MemberRole, whenText } from './member-types';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

type What = 'open' | 'forget' | 'ready' | 'bring' | 'end';
interface Row {
  id: string;
  /** The first column: a member, or a property with its owner under it. */
  name: string;
  owner?: string;
  person: { id: string; role: MemberRole; city: string | null; email: string };
  at: string;
  state: State;
  by?: string;
  what: What;
}
const DAY_MS = 86_400_000;
const LIST: Record<DeletionTab, string> = { back: '/admin/deletions/accounts?tab=back', over: '/admin/deletions/accounts?tab=over', data: '/admin/deletions/data', listings: '/admin/deletions/listings' };
const PATH: Record<What, (id: string) => string> = {
  open: (id) => `/admin/members/${id}/open-closed`,
  forget: (id) => `/admin/members/${id}/delete`,
  ready: (id) => `/admin/deletions/data/${id}/ready`,
  bring: (id) => `/admin/listings/${id}/bring-back`,
  end: (id) => `/admin/listings/${id}/forget`,
};
const isAsk = (r: ClosedAccount | DataAsk | TakenListing): r is DataAsk => 'member' in r;
const isListing = (r: ClosedAccount | DataAsk | TakenListing): r is TakenListing => 'title' in r;

/** Super Admin > Settings > "Deleted accounts and data" (V3-2, P1 Master Control; Phase 10.7): what is closed or deleted can come back for 30 days; after them nothing goes by itself. */
export function DeletionsScreen({ start }: { start: DeletionTab }) {
  const { messages, locale } = usePreferences();
  const { deletions: t, memberControl: c, admin: a } = messages;
  const toast = useToast();
  const wide = useControlTable();
  const [tab, setTab] = useState(start);
  const [place, setPlace] = useState<Place>(FIRST);
  const [numbers, setNumbers] = useState<Record<DeletionTab, number> | null>(null);
  const [asking, setAsking] = useState<Row | null>(null);
  /** Phone: the one in the card. */
  const [shown, setShown] = useState<Row | null>(null);
  const loadNumbers = useCallback(async () => {
    const res = await api<Record<DeletionTab, number>>('/admin/deletions/numbers');
    if (res.ok) setNumbers(res.data);
  }, []);
  useRefresh(loadNumbers);
  const answer = useList<ClosedAccount | DataAsk | TakenListing>(LIST[tab], place, setPlace);

  const time = (until: string, over: boolean): State =>
    over ? { tone: 'warn', text: c.over } : { tone: 'info', text: fill(t.left, { d: days(Math.max(1, Math.ceil((Date.parse(until) - Date.now()) / DAY_MS)), locale) }) };
  const rowOf = (r: ClosedAccount | DataAsk | TakenListing): Row => {
    if (isAsk(r)) return { id: r.id, name: r.member.fullName, person: r.member, at: r.at, state: { tone: 'warn', text: a.state.PENDING }, what: 'ready' };
    if (isListing(r)) return { id: r.id, name: r.title, owner: r.owner.fullName, person: r.owner, at: r.at, state: time(r.until, r.over), what: r.over ? 'end' : 'bring' };
    const over = Date.parse(r.until) <= Date.now();
    return { id: r.id, name: r.fullName, person: r, at: r.closedAt, state: time(r.until, over), by: c.by[r.by], what: over ? 'forget' : 'open' };
  };
  const list = { ...answer, items: answer.items?.map(rowOf) ?? null };
  const words: Record<What, { button: string; title: string; sub: string; done: string }> = {
    open: { button: c.open, title: c.openTitle, sub: c.openSub, done: a.done['member.open_closed'] },
    forget: { button: c.forget, title: c.forgetTitle, sub: c.forgetSub, done: t.ended },
    ready: { button: t.ready, title: t.readyTitle, sub: t.readySub, done: t.readyDone },
    bring: { button: t.bring, title: t.bringTitle, sub: t.bringSub, done: t.brought },
    end: { button: t.end, title: t.endTitle, sub: t.endSub, done: t.ended },
  };
  const hard = (what: What) => what === 'forget' || what === 'end';
  const props = tab === 'listings';
  const asked = tab === 'data';
  const dateLabel = asked ? messages.tables.asked : props ? t.deleted : c.on;
  const mark = (r: Row) => (initials(r.owner ?? r.name));

  const tabs = (
    <ControlTabs
      label={t.title}
      options={DELETION_TABS.map((value) => ({ value, label: numbers?.[value] ? `${t.tabs[value]} (${numbers[value]})` : t.tabs[value] }))}
      value={tab}
      onChange={(next) => {
        setTab(next);
        setPlace(FIRST);
      }}
    />
  );
  const empty = { icon: tab === 'back' || props ? SECTION_ICON.members : asked ? PAPER : TICK, good: tab === 'over', title: t.none[tab][0] ?? '', sub: t.none[tab][1] };
  const dialog = asking ? (
    <ReasonDialog<{ mailed?: boolean } | undefined>
      title={fill(words[asking.what].title, { name: asking.name })}
      sub={asking.owner ? `${asking.name}, ${asking.owner}. ${words[asking.what].sub}` : words[asking.what].sub}
      button={words[asking.what].button}
      danger={hard(asking.what)}
      noReason={asking.what === 'ready'}
      send={(reason) => api(PATH[asking.what](asking.id), { method: 'POST', body: asking.what === 'ready' ? {} : { reason } })}
      onClose={() => setAsking(null)}
      onDone={(data) => {
        const text = data?.mailed === false ? t.readyNoMail : words[asking.what].done;
        toast(asking.owner ? text : { name: asking.name, text });
        setAsking(null);
        setShown(null);
        void answer.load();
        void loadNumbers();
      }}
    />
  ) : null;

  if (wide) {
    const columns: Column<Row>[] = [
      { label: props ? t.property : a.member, cell: (r) => <NameCell mark={mark(r)} name={props ? r.name : <MemberLink id={r.person.id} name={r.name} />} sub={props ? r.owner : r.person.email} /> },
      { label: a.role, width: 118, cell: (r) => <span className={members.role}>{messages.panel.role[r.person.role]}</span> },
      { label: a.city, width: 135, cell: (r) => <CityCell city={r.person.city} /> },
      { label: dateLabel, width: asked ? 180 : 125, cell: (r) => <span className={control.date}>{asked ? whenText(a, r.at) : dateText(r.at)}</span> },
      ...(props || asked ? [] : [{ label: c.who, width: 135, cell: (r: Row) => <span className={control.small}>{r.by}</span> }]),
      ...(asked || tab === 'over' ? [] : [{ label: t.leftLabel, width: 170, cell: (r: Row) => <StateLine {...r.state} /> }]),
    ];
    return (
      <div className={`${members.page} ${control.page}`}>
        <ControlCard head={tabs} right={null}>
          <ControlTable list={list} empty={empty} columns={columns} action={{ label: a.action, width: 165, cell: (r) => <RowButton text={words[r.what].button} name={r.name} onClick={() => setAsking(r)} /> }} />
        </ControlCard>
        {dialog}
      </div>
    );
  }
  return (
    <div className={lines.page}>
      {tabs}
      <ControlLines
        list={list}
        empty={empty}
        onOpen={setShown}
        line={(r) => ({
          mark: mark(r),
          name: r.name,
          // On the tab "30 days over" they all are.
          badge: r.what === 'forget' ? undefined : r.state,
          sub: r.owner ? <div className={lines.third}>{r.owner}</div> : <RoleAndCity role={r.person.role} city={r.person.city} />,
          third: <div className={lines.third}>{`${dateLabel}: ${dateText(r.at)}`}</div>,
        })}
      />
      {dialog ??
        (shown ? (
          <InfoCard
            mark={mark(shown)}
            name={shown.name}
            under={<StateLine {...shown.state} />}
            who={shown.person}
            facts={
              <>
                {shown.owner ? <Fact label={t.owner}>{shown.owner}</Fact> : null}
                <Fact label={a.email}>{shown.person.email}</Fact>
                <Fact label={dateLabel}>{whenText(a, shown.at)}</Fact>
                {shown.by ? <Fact label={c.who}>{shown.by}</Fact> : null}
              </>
            }
            buttons={[
              <Button key="go" fullWidth variant={hard(shown.what) ? 'secondary' : 'primary'} onClick={() => setAsking(shown)}>
                {words[shown.what].button}
              </Button>,
            ]}
            onClose={() => setShown(null)}
          />
        ) : null)}
    </div>
  );
}

const MemberLink = ({ id, name }: { id: string; name: string }) => (
  <Link href={`/app/members/${id}`} prefetch={false} className={control.link}>
    {name}
  </Link>
);
