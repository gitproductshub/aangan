'use client';

import { type ReactNode, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import demo from './Demo.module.css';
import type { DemoList, DemoOverview, DemoRow } from './demo-types';
import { DemoMemberDialog } from './DemoMemberDialog';
import { MemberSearch, SearchHelp } from './ListTools';
import { stateLabel, STATE_TONE } from './member-types';
import { CityCell, ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { MemberLines } from './MemberRows';
import styles from './Members.module.css';
import { CLOCK, PERSON, STOP } from './MembersTop';
import { StatCard } from './StatCard';
import { FIRST, type Place, useList } from './useList';

const HOURGLASS = 'M6.5 7h11M6.5 17h11M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1zM6 4v2a6 6 0 1 0 12 0V4a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z';
/** The simpler one of the computer's design. */
const HOURGLASS_WIDE = 'M6.5 3h11M6.5 21h11M8 3v4l4 5l4-5V3M8 21v-4l4-5l4 5v4';

/** Demo Manager (P1 Demo): running, ends in 3 days, ended; the waiting ones are in Approvals. A tap on a member changes his demo. `tabs`: a computer has them in this card. */
export function DemoMembers({ summary: s, onChanged, tabs }: { summary: DemoOverview['summary']; onChanged: () => Promise<void>; tabs?: ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.demo;
  const a = messages.admin;
  const wide = useControlTable();
  const [which, setWhich] = useState<DemoList>('running');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [place, setPlace] = useState<Place>(FIRST);
  const [open, setOpen] = useState<DemoRow | null>(null);
  const list = useList<DemoRow>(`/admin/demo/members?list=${which}${q ? `&q=${encodeURIComponent(q)}` : ''}`, place, setPlace);
  const show = (next: DemoList) => {
    setPlace(FIRST);
    setWhich(next);
  };
  const names: Record<DemoList, string> = { running: t.running, ending: t.ending, ended: t.ended };
  const ends = (m: DemoRow) => (m.demoEndsAt ? fill(m.status === 'DEMO' ? t.endsOn : t.endedOn, { d: dateText(m.demoEndsAt) }) : '');
  const rows = list.items ?? [];
  const cards = (
    <div className={styles.stats}>
      <StatCard tone={styles.info} icon={wide ? HOURGLASS_WIDE : HOURGLASS} label={t.running} value={s.running} pressed={which === 'running'} onClick={() => show('running')} />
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
            empty={{ icon: HOURGLASS_WIDE, ...empty }}
            columns={[
              {
                label: a.member,
                cell: (m) => <NameCell mark={initials(m.fullName)} name={m.fullName} sub={m.emailMasked ?? '—'} />,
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
    <div className={styles.page}>
      {cards}
      {converted ? <p className={demo.converted}>{converted}</p> : null}

      <div className={styles.panel}>
        <div className={styles.tools}>
          <p className={demo.listTitle}>{names[which]}</p>
          <div className={styles.filterRow}>
            {search}
          </div>
          <SearchHelp text={text} />
        </div>
        {!list.items ? (
          <div className={styles.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>
        ) : rows.length === 0 ? (
          <div className={styles.quiet}>
            <EmptyState {...empty} />
          </div>
        ) : (
          <>
            <MemberLines
              members={rows}
              onOpen={setOpen}
              third={(m) => (
                <span className={demo.third}>
                  <span className={`${styles.dot} ${styles[`${STATE_TONE[m.status]}Text`]}`}>{stateLabel(a, m, locale)}</span>
                  <span className={demo.ends}>{ends(m)}</span>
                </span>
              )}
            />
            <div className={styles.foot}>
              <ListFooter {...list.pager} />
            </div>
          </>
        )}
      </div>
      {dialog}
    </div>
  );
}
