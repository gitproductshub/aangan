'use client';

import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { useMedia } from '../../../lib/useMedia';
import demo from './Demo.module.css';
import type { DemoList, DemoOverview, DemoRow } from './demo-types';
import { DemoMemberDialog } from './DemoMemberDialog';
import { MemberSearch, SearchHelp } from './ListTools';
import { stateLabel, STATE_TONE } from './member-types';
import { MemberCell, MemberLines } from './MemberRows';
import styles from './Members.module.css';
import { CLOCK, PERSON, STOP } from './MembersTop';
import { StatCard } from './StatCard';
import { FIRST, type Place, useList } from './useList';

const HOURGLASS = 'M6.5 7h11M6.5 17h11M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1zM6 4v2a6 6 0 1 0 12 0V4a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z';

/** Demo Manager (P1 Demo): running, ends in 3 days, ended; the waiting ones are in Approvals. A tap on a member changes his demo. */
export function DemoMembers({ summary: s, onChanged }: { summary: DemoOverview['summary']; onChanged: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const t = messages.demo;
  const a = messages.admin;
  const wide = useMedia('(min-width: 1200px)');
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

  return (
    <div className={styles.page}>
      <div className={styles.stats}>
        <StatCard tone={styles.info} icon={HOURGLASS} label={t.running} value={s.running} pressed={which === 'running'} onClick={() => show('running')} />
        <StatCard tone={styles.warn} icon={CLOCK} label={t.ending} value={s.ending} pressed={which === 'ending'} onClick={() => show('ending')} />
        <StatCard tone={styles.bad} icon={STOP} label={t.ended} value={s.ended} pressed={which === 'ended'} onClick={() => show('ended')} />
        <StatCard tone={styles.info} icon={PERSON} label={a.waitingCard} value={s.waiting} href="/app/approvals" />
      </div>
      {s.hadDemo > 0 ? <p className={demo.converted}>{fill(t.converted, { a: s.becameActive, n: s.hadDemo, p: Math.round((s.becameActive / s.hadDemo) * 100) })}</p> : null}

      <div className={styles.panel}>
        <div className={styles.tools}>
          <p className={demo.listTitle}>{names[which]}</p>
          <div className={styles.filterRow}>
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
          </div>
          <SearchHelp text={text} />
        </div>
        {!list.items ? (
          <div className={styles.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>
        ) : rows.length === 0 ? (
          <div className={styles.quiet}>
            <EmptyState title={q ? a.noneTitle : t.none} sub={q ? a.noneSub : t.noneSub[which]} />
          </div>
        ) : (
          <>
            {wide ? (
              <table className={styles.table}>
                <thead>
                  <tr>
                    {[a.member, a.role, a.city, a.status, t.endsLabel, a.action].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className={styles.who}>
                          <MemberCell member={m} />
                        </div>
                      </td>
                      <td>
                        <span className={styles.role}>{messages.panel.role[m.role]}</span>
                      </td>
                      <td>{m.city ?? '—'}</td>
                      <td>
                        <div className={styles.states}>
                          <Badge tone={STATE_TONE[m.status]} className={styles.dotted}>
                            {stateLabel(a, m, locale)}
                          </Badge>
                          {m.ownDays ? <span className={styles.role}>{t.ownDays}</span> : null}
                        </div>
                      </td>
                      <td className={styles.joined}>{m.demoEndsAt ? dateText(m.demoEndsAt) : '—'}</td>
                      <td>
                        <button type="button" className={styles.open} aria-label={`${t.change}: ${m.fullName}`} onClick={() => setOpen(m)}>
                          {t.change}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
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
            )}
            <div className={styles.foot}>
              <ListFooter {...list.pager} />
            </div>
          </>
        )}
      </div>
      {open ? (
        <DemoMemberDialog
          member={open}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            void list.load();
            void onChanged();
          }}
        />
      ) : null}
    </div>
  );
}
