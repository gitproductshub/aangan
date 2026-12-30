'use client';

import { type ReactNode, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { LOCK } from '../../../lib/page-icons';
import { BlockDialog } from './BlockDialog';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { AddButton, ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { Fact, InfoCard, StateLine } from './InfoCard';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';
import styles from './Watch.module.css';
import type { BlockedRow } from './watch-types';

const TONE = { ON: 'bad', OVER: 'off', OPENED: 'off' } as const;

/** Blocked internet connections (P1 Security "blocked IP"): the ones that count now and, for 90 days, those before. */
export function WatchBlocked({ tabs, own }: { tabs: ReactNode; own: string | null }) {
  const { messages } = usePreferences();
  const t = messages.watch;
  const wide = useControlTable();
  const toast = useToast();
  const [place, setPlace] = useState<Place>(FIRST);
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<BlockedRow | null>(null);
  const [opening, setOpening] = useState<BlockedRow | null>(null);
  const list = useList<BlockedRow>('/admin/watch/blocked', place, setPlace);
  const until = (b: BlockedRow) => (b.until ? `${dateText(b.until)}, ${timeText(b.until)}` : t.untilOpen);
  const add = <AddButton text={t.blockNew} onClick={() => setAdding(true)} />;
  const empty = { icon: LOCK, good: true, title: t.noBlocked, sub: t.noBlockedSub };
  const mark = <Icon path={LOCK} size={20} strokeWidth={1.9} />;
  const dialogs = (
    <>
      {adding ? (
        <BlockDialog
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            setPlace(FIRST);
            toast(t.blockedNow);
            void list.load();
          }}
        />
      ) : null}
      {opening ? (
        <ReasonDialog
          title={t.openTitle}
          sub={t.openSub}
          button={t.open}
          send={(reason) => api(`/admin/watch/blocked/${opening.id}/open`, { method: 'POST', body: { reason } })}
          onClose={() => setOpening(null)}
          onDone={() => {
            setOpening(null);
            setShown(null);
            toast(t.openedNow);
            void list.load();
          }}
        />
      ) : null}
    </>
  );
  const foot = own ? (
    <p className={wide ? styles.foot : styles.own}>
      {t.ownNow}: <b>{own}</b>
    </p>
  ) : null;
  if (wide) {
    return (
      <>
        <ControlCard head={tabs} right={add}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.connection, width: 250, cell: (b) => <NameCell square mark={mark} name={b.net} sub={b.by} /> },
              { label: t.reason, cell: (b) => <span className={styles.why}>{b.reason}</span> },
              { label: t.since, width: 120, cell: (b) => <span className={control.date}>{dateText(b.at)}</span> },
              { label: t.until, width: 190, cell: (b) => <span className={control.date}>{until(b)}</span> },
              {
                label: messages.admin.status,
                width: 120,
                cell: (b) => (
                  <Badge tone={TONE[b.state]} className={members.dotted}>
                    {t.states[b.state]}
                  </Badge>
                ),
              },
            ]}
            action={{ label: messages.admin.action, width: 150, cell: (b) => (b.state === 'ON' ? <RowButton text={t.open} name={b.net} onClick={() => setOpening(b)} /> : null) }}
          />
          {foot}
        </ControlCard>
        {dialogs}
      </>
    );
  }
  return (
    <>
      <ControlLines
        list={list}
        add={add}
        empty={empty}
        onOpen={setShown}
        line={(b) => ({ mark, name: b.net, badge: { tone: TONE[b.state], text: t.states[b.state] }, sub: <p className={lines.small}>{b.reason}</p> })}
      />
      {foot}
      {shown && !opening ? (
        <InfoCard
          mark={mark}
          name={shown.net}
          under={<StateLine tone={TONE[shown.state]} text={t.states[shown.state]} />}
          facts={
            <>
              <Fact label={t.since}>{`${dateText(shown.at)}, ${timeText(shown.at)}`}</Fact>
              <Fact label={t.until}>{until(shown)}</Fact>
              {shown.by ? <Fact label={t.by}>{shown.by}</Fact> : null}
              <Fact label={t.reason}>{shown.reason}</Fact>
            </>
          }
          buttons={
            shown.state === 'ON'
              ? [
                  <Button key="open" fullWidth onClick={() => setOpening(shown)}>
                    {t.open}
                  </Button>,
                ]
              : []
          }
          onClose={() => setShown(null)}
        />
      ) : null}
      {dialogs}
    </>
  );
}
