'use client';

import Link from 'next/link';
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
import { ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { Fact, InfoCard, StateLine } from './InfoCard';
import { adminErrorText } from './member-types';
import { ALERT } from './MemberRows';
import members from './Members.module.css';
import { FIRST, type Place, useList } from './useList';
import { useOpenItem } from './useOpenItem';
import styles from './Watch.module.css';
import { aboutText, type AlertRow, numberText } from './watch-types';

const CHART = 'M4 20V10M10 20V4M16 20v-7M22 20H2';
const PLUG = 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4';
const ICONS: Record<AlertRow['kind'], string> = { LOGIN: LOCK, TRAFFIC: ALERT, DATA: CHART, COMPANY: PLUG };

/** What was unusual (V5-24): the newest first; one that is opened counts as seen. */
export function WatchAlerts({ tabs, waiting, own, open, onChanged }: { tabs: ReactNode; waiting: number; own: string | null; open?: string; onChanged: () => void }) {
  const { messages } = usePreferences();
  const t = messages.watch;
  const wide = useControlTable();
  const toast = useToast();
  const [place, setPlace] = useState<Place>(FIRST);
  const [shown, setShown] = useState<AlertRow | null>(null);
  const [blocking, setBlocking] = useState<string | null>(null);
  const list = useList<AlertRow>('/admin/watch/alerts', place, setPlace);
  const reload = () => {
    onChanged();
    void list.load();
  };
  const see = async (alert: AlertRow) => {
    setShown(alert);
    if (!alert.seen && (await api(`/admin/watch/alerts/${alert.id}/seen`, { method: 'POST', body: {} })).ok) reload();
  };
  useOpenItem<AlertRow>(open ? `/admin/watch/alerts?id=${encodeURIComponent(open)}` : null, (alert) => void see(alert));
  const seeAll = async () => {
    const res = await api('/admin/watch/alerts/seen', { method: 'POST', body: {} });
    if (!res.ok) return toast(adminErrorText(messages, res));
    reload();
  };

  const stateOf = (a: AlertRow) => ({ tone: a.seen ? ('off' as const) : ('warn' as const), text: a.seen ? t.seen : t.fresh });
  const when = (iso: string) => `${dateText(iso)}, ${timeText(iso)}`;
  const mark = (a: AlertRow) => <Icon path={ICONS[a.kind]} size={20} strokeWidth={1.9} />;
  const empty = { icon: LOCK, good: true, title: t.none, sub: t.noneSub };
  const all = waiting > 0 ? (
    <button type="button" className={styles.all} onClick={() => void seeAll()}>
      {t.seeAll}
    </button>
  ) : null;
  const dialogs = (
    <>
      {shown && !blocking ? (
        <InfoCard
          mark={mark(shown)}
          name={t.kinds[shown.kind]}
          under={<StateLine tone={shown.seen ? 'off' : 'warn'} text={when(shown.lastAt)} />}
          facts={
            <>
              <Fact label={shown.member ? t.member : shown.company ? t.company : t.connection}>{aboutText(messages, shown)}</Fact>
              {shown.member ? <Fact label={messages.admin.role}>{messages.panel.role[shown.member.role]}</Fact> : null}
              {numberText(messages, shown) ? <Fact label={t.howMuch}>{numberText(messages, shown)}</Fact> : null}
              <Fact label={t.since}>{when(shown.at)}</Fact>
              <Fact label={t.lastAt}>{when(shown.lastAt)}</Fact>
              {shown.blocked ? <Fact label={messages.admin.status}>{t.states.ON}</Fact> : null}
            </>
          }
          text={<p className={styles.words}>{t.what[shown.kind]}</p>}
          buttons={
            shown.member ? (
              [
                <Link key="member" href={`/app/members/${shown.member.id}`} prefetch={false} className={styles.link}>
                  {t.openMember}
                </Link>,
              ]
            ) : shown.ip && !shown.blocked && shown.ip !== own ? (
              [
                <Button key="block" variant="outline" fullWidth onClick={() => setBlocking(shown.ip)}>
                  {t.blockNew}
                </Button>,
              ]
            ) : []
          }
          onClose={() => setShown(null)}
        />
      ) : null}
      {blocking ? (
        <BlockDialog
          address={blocking}
          onClose={() => setBlocking(null)}
          onDone={() => {
            setBlocking(null);
            setShown(null);
            toast(t.blockedNow);
            reload();
          }}
        />
      ) : null}
    </>
  );

  if (wide) {
    return (
      <>
        <ControlCard head={tabs} right={all}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.alert, cell: (a) => <NameCell square mark={mark(a)} name={t.kinds[a.kind]} sub={numberText(messages, a)} /> },
              { label: t.about, width: 330, cell: (a) => <NameLines name={aboutText(messages, a)} sub={a.member ? messages.panel.role[a.member.role] : a.company ? t.company : a.blocked ? t.states.ON : t.connection} /> },
              { label: t.lastAt, width: 190, cell: (a) => <span className={control.date}>{when(a.lastAt)}</span> },
              {
                label: messages.admin.status,
                width: 120,
                cell: (a) => (
                  <Badge tone={stateOf(a).tone} className={members.dotted}>
                    {stateOf(a).text}
                  </Badge>
                ),
              },
            ]}
            action={{ label: messages.admin.action, width: 120, cell: (a) => <RowButton text={messages.admin.view} name={`${t.kinds[a.kind]}, ${aboutText(messages, a)}`} onClick={() => void see(a)} /> }}
          />
        </ControlCard>
        {dialogs}
      </>
    );
  }
  return (
    <>
      <ControlLines
        list={list}
        add={all}
        empty={empty}
        onOpen={(a) => void see(a)}
        line={(a) => ({ mark: mark(a), name: t.kinds[a.kind], badge: a.seen ? undefined : stateOf(a), sub: <p className={lines.small}>{aboutText(messages, a)}</p>, third: <p className={lines.small}>{when(a.lastAt)}</p> })}
      />
      {dialogs}
    </>
  );
}

function NameLines({ name, sub }: { name: string; sub?: string | null }) {
  return (
    <div className={members.whoText}>
      <p className={control.name}>{name}</p>
      {sub ? <p className={members.whoMail}>{sub}</p> : null}
    </div>
  );
}
