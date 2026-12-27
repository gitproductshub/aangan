'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import lines from '../_admin/ControlLines.module.css';
import { CityCell, type Column, ControlCard, ControlTable, ControlTabs, NameCell, RowButton, TICK, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import { LateChip } from '../_admin/ListTools';
import { RoleAndCity } from '../_admin/MemberRows';
import { whenText } from '../_admin/member-types';
import members from '../_admin/Members.module.css';
import { CLOCK } from '../_admin/MembersTop';
import { ReasonDialog } from '../_admin/ReasonDialog';
import records from '../_admin/Records.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useOpenItem } from '../_admin/useOpenItem';
import styles from './Locker.module.css';
import { type AdminDoor, DOOR_TONE } from './locker-types';

const SHOWS = ['WAITING', 'OPEN', 'ALL'] as const;
type Step = 'open' | 'refuse' | 'close';

/** Super Admin > Papers of projects (P3 "only admin-verified"; Phase 7.6): who the developer said yes to. Aangan looks who it is, then the papers open. */
export function LockerQueue({ open: named, late }: { open?: string; late?: boolean }) {
  const { messages } = usePreferences();
  const { locker: t, admin: a } = messages;
  const toast = useToast();
  const wide = useControlTable();
  const [show, setShow] = useState<(typeof SHOWS)[number]>('WAITING');
  const [test, setTest] = useState(false);
  const [lateOnly, setLateOnly] = useState(late);
  const [place, setPlace] = useState<Place>(FIRST);
  const [shown, setShown] = useState<AdminDoor | null>(null);
  const [asking, setAsking] = useState<{ door: AdminDoor; step: Step } | null>(null);
  const onlyLate = lateOnly && !wide && show === 'WAITING';
  useOpenItem<AdminDoor>(named ? `/admin/locker?only=${encodeURIComponent(named)}` : null, setShown);
  const list = useList<AdminDoor>(`/admin/locker?${new URLSearchParams({ show, ...(test && { test: '1' }), ...(onlyLate && { late: '1' }) })}`, place, setPlace);
  const nameOf = (d: AdminDoor) => d.name ?? t.away;
  const words = { open: [t.admin.open, t.admin.openAsk], refuse: [t.admin.refuse, t.admin.refuseAsk], close: [t.close, t.closeAsk] } as const;
  const stepsOf = (d: AdminDoor): Step[] => (d.state === 'AGREED' ? ['refuse', 'open'] : d.state === 'OPEN' ? ['close'] : []);
  const pick = (next: () => void) => {
    next();
    setPlace(FIRST);
  };
  const tabs = <ControlTabs label={t.admin.title} value={show} options={SHOWS.map((value) => ({ value, label: { WAITING: t.admin.waiting, OPEN: t.admin.opened, ALL: t.admin.all }[value] }))} onChange={(next) => pick(() => setShow(next))} />;
  const tests = (
    <button type="button" className={records.tests} aria-pressed={test} onClick={() => pick(() => setTest(!test))}>
      {t.admin.tests}
    </button>
  );
  const empty = show === 'WAITING' ? { icon: TICK, good: true, title: t.admin.none[0] ?? '', sub: t.admin.none[1] } : { icon: CLOCK, title: t.admin.nothing };
  const when = (d: AdminDoor) => (d.agreedAt ? dateText(d.agreedAt) : '—');
  const columns: Column<AdminDoor>[] = [
    { label: a.member, cell: (d) => <NameCell mark={initials(nameOf(d))} name={nameOf(d)} sub={messages.panel.role[d.role]} /> },
    { label: a.city, width: 130, cell: (d) => <CityCell city={d.city} /> },
    {
      label: t.project,
      width: 270,
      cell: (d) => (
        <>
          <p className={control.by}>{d.project.name ?? messages.project.noName}</p>
          <p className={control.small}>{d.company}</p>
        </>
      ),
    },
    { label: t.asked, width: 120, cell: (d) => dateText(d.at) },
    { label: a.status, width: 170, cell: (d) => <Badge tone={DOOR_TONE[d.state]}>{t.state[d.state]}</Badge> },
  ];
  const dialog = asking ? (
    <ReasonDialog
      title={fill(words[asking.step][1][0] ?? '', { n: nameOf(asking.door) })}
      sub={words[asking.step][1][1] ?? ''}
      button={words[asking.step][0]}
      noReason
      danger={asking.step !== 'open'}
      send={() => api(`/admin/locker/doors/${asking.door.id}/${asking.step}`, { method: 'POST', body: {} })}
      onClose={() => setAsking(null)}
      onDone={() => {
        toast(t.done[asking.step]);
        setAsking(null);
        setShown(null);
        void list.load();
      }}
    />
  ) : null;
  const card = shown ? (
    <InfoCard
      mark={initials(nameOf(shown))}
      name={nameOf(shown)}
      under={<StateLine tone={DOOR_TONE[shown.state]} text={t.state[shown.state]} />}
      who={shown}
      facts={
        <>
          <Fact label={t.phone}>{shown.phone ?? '—'}</Fact>
          <Fact label={t.project}>{shown.project.name ?? messages.project.noName}</Fact>
          <Fact label={t.company}>{shown.company ?? '—'}</Fact>
          <Fact label={t.admin.agreed}>{when(shown)}</Fact>
          {shown.state === 'OPEN' && shown.endsAt ? <Fact label={t.until}>{dateText(shown.endsAt)}</Fact> : null}
          <Fact label={t.looked}>{shown.looks ? fill(t.lookedN, { n: shown.looks }) : t.lookedNone}</Fact>
          {shown.lastLook ? <Fact label={t.lastLook}>{whenText(a, shown.lastLook)}</Fact> : null}
        </>
      }
      buttons={stepsOf(shown).map((step) => (
        <Button key={step} variant={step === 'open' ? 'primary' : 'secondary'} fullWidth onClick={() => setAsking({ door: shown, step })}>
          {words[step][0]}
        </Button>
      ))}
      onClose={() => setShown(null)}
    >
      <Link href={`/app/projects/${shown.project.id}/locker`} prefetch={false} className={styles.link}>
        {t.admin.see}
      </Link>
    </InfoCard>
  ) : null;
  if (wide)
    return (
      <div className={`${members.page} ${control.page}`}>
        <ControlCard head={tabs} right={tests}>
          <ControlTable list={list} columns={columns} empty={empty} action={{ label: a.action, width: 110, cell: (d) => <RowButton text={d.state === 'AGREED' ? a.review : a.view} name={nameOf(d)} onClick={() => setShown(d)} /> }} />
        </ControlCard>
        {dialog ?? card}
      </div>
    );
  return (
    <div className={lines.page}>
      {tabs}
      {tests}
      {onlyLate ? <LateChip onClear={() => pick(() => setLateOnly(false))} /> : null}
      <ControlLines
        list={list}
        empty={empty}
        onOpen={setShown}
        line={(d) => ({ mark: initials(nameOf(d)), name: nameOf(d), badge: { tone: DOOR_TONE[d.state], text: t.state[d.state] }, sub: <RoleAndCity role={d.role} city={d.city} />, third: <p className={styles.quiet}>{d.project.name ?? messages.project.noName}</p> })}
      />
      {dialog ?? card}
    </div>
  );
}
