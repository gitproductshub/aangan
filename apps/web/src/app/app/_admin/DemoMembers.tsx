'use client';

import { type ReactNode, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import type { DemoList, DemoOverview, DemoRow } from './demo-types';
import { DemoMemberDialog } from './DemoMemberDialog';
import { Fact, InfoCard, StateLine } from './InfoCard';
import { MemberSearch, SearchHelp } from './ListTools';
import { stateLabel, STATE_TONE } from './member-types';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { CityCell, ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { RoleAndCity } from './MemberRows';
import styles from './Members.module.css';
import { CLOCK, PERSON, STOP } from './MembersTop';
import { StatCard } from './StatCard';
import { FIRST, type Place, useList } from './useList';
import { useOpenItem } from './useOpenItem';

export const HOURGLASS = 'M6.5 3h11M6.5 21h11M8 3v4l4 5l4-5V3M8 21v-4l4-5l4 5v4';

/** Demo Manager (P1 Demo): running, ends in 3 days, ended; the waiting ones are in Approvals. A tap on a member changes his demo. `tabs`: a computer has them in this card. */
export function DemoMembers({ summary: s, onChanged, tabs, show: first = 'running', open: openId }: { summary: DemoOverview['summary']; onChanged: () => Promise<void>; tabs?: ReactNode; show?: DemoList; open?: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.demo;
  const a = messages.admin;
  const wide = useControlTable();
  const [which, setWhich] = useState<DemoList>(first);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [place, setPlace] = useState<Place>(FIRST);
  /** Phone: the member in the card; `open`: the one whose demo is changed. */
  const [shown, setShown] = useState<DemoRow | null>(null);
  const [open, setOpen] = useState<DemoRow | null>(null);
  useOpenItem<DemoRow>(openId ? `/admin/demo/members?list=${first}&only=${encodeURIComponent(openId)}` : null, setOpen);
  const list = useList<DemoRow>(`/admin/demo/members?list=${which}${q ? `&q=${encodeURIComponent(q)}` : ''}`, place, setPlace);
  const show = (next: DemoList) => {
    setPlace(FIRST);
    setWhich(next);
  };
  const names: Record<DemoList, string> = { running: t.running, ending: t.ending, ended: t.ended };
  const stateOf = (m: DemoRow) => ({ tone: STATE_TONE[m.status], text: stateLabel(a, m, locale) });
  const cards = (
    <div className={wide ? styles.stats : `${styles.stats} ${lines.stats}`}>
      <StatCard tone={styles.info} icon={HOURGLASS} label={t.running} value={s.running} pressed={which === 'running'} onClick={() => show('running')} />
      <StatCard tone={styles.warn} icon={CLOCK} label={t.ending} value={s.ending} pressed={which === 'ending'} onClick={() => show('ending')} />
      <StatCard tone={styles.bad} icon={STOP} label={t.ended} value={s.ended} pressed={which === 'ended'} onClick={() => show('ended')} />
      <StatCard tone={styles.info} icon={PERSON} label={a.waitingCard} value={s.waiting} href="/app/approvals" />
    </div>
  );
  const converted = s.hadDemo > 0 ? fill(t.converted, { a: s.becameActive, n: s.hadDemo, p: Math.round((s.becameActive / s.hadDemo) * 100) }) : '';
  const search = (
    <MemberSearch
      text={text}
      q={q}
      placeholder={a.searchPh}
      onText={setText}
      onSearch={(next) => {
        setPlace(FIRST);
        setQ(next);
      }}
    />
  );
  const dialog = open ? (
    <DemoMemberDialog
      member={open}
      onClose={() => setOpen(null)}
      onDone={() => {
        setOpen(null);
        setShown(null);
        void list.load();
        void onChanged();
      }}
    />
  ) : null;
  const empty = { title: q ? a.noneTitle : t.none, sub: q ? a.noneSub : t.noneSub[which] };
  if (wide) {
    return (
      <>
        <ControlCard head={tabs} right={search}>
          <div className={control.top}>
            <SearchHelp text={text} />
            {cards}
            <p className={control.listName}>
              <b>{names[which]}</b> {converted}
            </p>
          </div>
          <ControlTable
            list={list}
            empty={{ icon: HOURGLASS, ...empty }}
            columns={[
              {
                label: a.member,
                cell: (m) => <NameCell mark={initials(m.fullName)} name={m.fullName} sub={m.email} />,
              },
              { label: a.role, width: 128, cell: (m) => <span className={styles.role}>{messages.panel.role[m.role]}</span> },
              { label: a.city, width: 160, cell: (m) => <CityCell city={m.city} /> },
              {
                label: a.status,
                width: 272,
                cell: (m) => (
                  <div className={styles.states}>
                    <Badge tone={STATE_TONE[m.status]} className={styles.dotted}>
                      {stateLabel(a, m, locale)}
                    </Badge>
                    {m.ownDays ? <span className={styles.role}>{t.ownDays}</span> : null}
                  </div>
                ),
              },
              { label: t.endsLabel, width: 128, cell: (m) => <span className={control.date}>{m.demoEndsAt ? dateText(m.demoEndsAt) : '—'}</span> },
            ]}
            action={{ label: a.action, width: 120, cell: (m) => <RowButton text={t.change} name={m.fullName} onClick={() => setOpen(m)} /> }}
          />
        </ControlCard>
        {dialog}
      </>
    );
  }
  return (
    <>
      {cards}
      <div className={lines.search}>
        <div className={styles.filterRow}>{search}</div>
        <SearchHelp text={text} />
      </div>
      <p className={lines.listName}>
        <b>{names[which]}</b>
        {converted}
      </p>
      <ControlLines
        list={list}
        countBelow
        empty={{ icon: HOURGLASS, ...empty }}
        onOpen={setShown}
        line={(m) => ({
          mark: initials(m.fullName),
          name: m.fullName,
          sub: <RoleAndCity role={m.role} city={m.city} />,
          third: (
            <div className={lines.state}>
              <StateLine {...stateOf(m)} />
              {m.ownDays ? <span className={lines.beside}>{t.ownDays}</span> : null}
            </div>
          ),
        })}
      />
      {dialog ??
        (shown ? (
          <InfoCard
            mark={initials(shown.fullName)}
            name={shown.fullName}
            under={<StateLine {...stateOf(shown)} />}
            who={shown}
            facts={
              <>
                <Fact label={a.email}>{shown.email}</Fact>
                <Fact label={shown.status === 'DEMO' ? t.endsLabel : t.ended}>{shown.demoEndsAt ? dateText(shown.demoEndsAt) : '—'}</Fact>
                {shown.ownDays ? <Fact label={messages.tables.days}>{t.ownDays}</Fact> : null}
              </>
            }
            buttons={[
              <Button key="change" fullWidth onClick={() => setOpen(shown)}>
                {t.change}
              </Button>,
            ]}
            onClose={() => setShown(null)}
          />
        ) : null)}
    </>
  );
}
