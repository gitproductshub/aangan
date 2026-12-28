'use client';

import { type ReactNode, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { TALK } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import { CityCell, type Column, ControlCard, ControlTable, ControlTabs, NameCell, RowButton, useControlTable } from '../_admin/ControlTable';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import { RoleAndCity } from '../_admin/MemberRows';
import { whenText } from '../_admin/member-types';
import members from '../_admin/Members.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { PhoneLinks } from '../_enquiry/ContactLinks';
import { AskCard } from '../_property/AskCard';
import styles from './Locker.module.css';
import { DOOR_TONE, type DoorLine, lockerWrong, type Look } from './locker-types';
import { PAPER } from './PaperFiles';

type OwnDoor = DoorLine & { project?: { id: string; name: string | null } };
type Step = 'yes' | 'no' | 'close';

/** Who wants to see the papers, with yes and no; and who looked at which paper. Super Admin decides in his own list: here he sees only who looked. */
export function DoorsCard({ id, looks }: { id: string; looks: boolean }) {
  const t = usePreferences().messages.locker;
  const [show, setShow] = useState<'who' | 'looks'>(looks ? 'looks' : 'who');
  const head = looks ? (
    <h2 className={members.dName}>{t.looks}</h2>
  ) : (
    <ControlTabs
      label={t.who}
      value={show}
      options={[
        { value: 'who', label: t.who },
        { value: 'looks', label: t.looks },
      ]}
      onChange={setShow}
    />
  );
  const base = looks ? `/admin/locker/projects/${id}` : `/developer/projects/${id}/locker`;
  return show === 'who' ? <Doors path={`${base}/doors`} head={head} /> : <Looks path={`${base}/looks`} head={head} />;
}

/** Each time a paper was opened. */
function Looks({ path, head }: { path: string; head: ReactNode }) {
  const { messages } = usePreferences();
  const { locker: t, admin: a } = messages;
  const wide = useControlTable();
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<Look>(path, place, setPlace);
  const empty = { icon: PAPER, title: t.noLooks[0] ?? '', sub: t.noLooks[1] };
  const paperName = (l: Look) => messages.project.papers.names[l.paper];
  const nameOf = (l: Look) => l.name ?? t.aangan;
  if (!wide)
    return (
      <>
        {head}
        <ControlLines list={list} empty={empty} line={(l) => ({ mark: initials(nameOf(l)), name: nameOf(l), sub: <p className={styles.quiet}>{`${paperName(l)} · ${whenText(a, l.at)}`}</p> })} />
      </>
    );
  const columns: Column<Look>[] = [
    { label: t.person, cell: (l) => <NameCell mark={initials(nameOf(l))} name={nameOf(l)} /> },
    { label: t.paper, width: 220, cell: paperName },
    { label: t.when, width: 240, cell: (l) => whenText(a, l.at) },
  ];
  return (
    <ControlCard head={head}>
      <ControlTable list={list} columns={columns} empty={empty} />
    </ControlCard>
  );
}

/** Of one project, or (`all`) of every project of the developer. */
export function Doors({ path, head, all = false }: { path: string; head: ReactNode; all?: boolean }) {
  const { messages } = usePreferences();
  const { locker: t, admin: a } = messages;
  const toast = useToast();
  const wide = useControlTable();
  const [place, setPlace] = useState<Place>(FIRST);
  const [open, setOpen] = useState<OwnDoor | null>(null);
  const [asking, setAsking] = useState<{ door: DoorLine; step: Step } | null>(null);
  const list = useList<OwnDoor>(path, place, setPlace);
  const nameOf = (d: DoorLine) => d.name ?? t.away;
  const stepsOf = (d: DoorLine): Step[] => (d.state === 'ASKED' ? ['no', 'yes'] : d.state === 'AGREED' || d.state === 'OPEN' ? ['close'] : []);
  const words = { yes: [t.yes, t.yesAsk], no: [t.no, t.noAsk], close: [t.close, t.closeAsk] } as const;
  const go = async ({ door, step }: { door: DoorLine; step: Step }): Promise<string | null> => {
    const res = await api(`/developer/locker/doors/${door.id}/${step}`, { method: 'POST', body: {} });
    if (!res.ok) return lockerWrong(res.error.code, messages);
    setAsking(null);
    setOpen(null);
    toast(t.done[step]);
    window.dispatchEvent(new Event(REFRESH_EVENT));
    return null;
  };
  const lookedText = (d: DoorLine) => (d.looks ? fill(t.lookedN, { n: d.looks }) : t.lookedNone);
  const empty = { icon: TALK, title: t.noDoors[0] ?? '', sub: t.noDoors[1] };
  const columns: Column<OwnDoor>[] = [
    { label: t.person, cell: (d) => <NameCell mark={initials(nameOf(d))} name={nameOf(d)} sub={messages.panel.role[d.role]} /> },
    ...(all ? [{ label: t.project, width: 230, cell: (d: OwnDoor) => d.project?.name ?? '—' }] : []),
    { label: a.city, width: 150, cell: (d) => <CityCell city={d.city} /> },
    { label: t.asked, width: 140, cell: (d) => dateText(d.at) },
    { label: t.looked, width: 120, cell: lookedText },
    { label: a.status, width: 220, cell: (d) => <Badge tone={DOOR_TONE[d.state]}>{t.state[d.state]}</Badge> },
  ];
  return (
    <>
      {wide ? (
        <ControlCard head={head}>
          <ControlTable list={list} columns={columns} empty={empty} action={{ label: a.action, width: 110, cell: (d) => <RowButton text={d.state === 'ASKED' ? a.review : a.view} name={nameOf(d)} onClick={() => setOpen(d)} /> }} />
        </ControlCard>
      ) : (
        <>
          {head}
          <ControlLines list={list} empty={empty} onOpen={setOpen} line={(d) => ({ mark: initials(nameOf(d)), name: nameOf(d), badge: { tone: DOOR_TONE[d.state], text: t.state[d.state] }, sub: <RoleAndCity role={d.role} city={d.city} />, third: all && d.project?.name ? <p className={styles.quiet}>{d.project.name}</p> : undefined })} />
        </>
      )}
      {open && !asking ? (
        <InfoCard
          mark={initials(nameOf(open))}
          name={nameOf(open)}
          under={<StateLine tone={DOOR_TONE[open.state]} text={t.state[open.state]} />}
          who={open}
          facts={
            <>
              {all && open.project ? <Fact label={t.project}>{open.project.name ?? '—'}</Fact> : null}
              <Fact label={t.asked}>{dateText(open.at)}</Fact>
              {open.state === 'OPEN' && open.endsAt ? <Fact label={t.until}>{dateText(open.endsAt)}</Fact> : null}
              <Fact label={t.looked}>{lookedText(open)}</Fact>
              {open.lastLook ? <Fact label={t.lastLook}>{whenText(a, open.lastLook)}</Fact> : null}
            </>
          }
          buttons={stepsOf(open).map((step) => (
            <Button key={step} variant={step === 'yes' ? 'primary' : 'secondary'} fullWidth onClick={() => setAsking({ door: open, step })}>
              {words[step][0]}
            </Button>
          ))}
          onClose={() => setOpen(null)}
        >
          {open.phone ? <PhoneLinks phone={open.phone} words="" /> : null}
        </InfoCard>
      ) : null}
      {asking ? <AskCard danger={asking.step !== 'yes'} title={fill(words[asking.step][1][0] ?? '', { n: nameOf(asking.door) })} sub={words[asking.step][1][1] ?? ''} button={words[asking.step][0]} yes={() => go(asking)} onClose={() => setAsking(null)} /> : null}
    </>
  );
}
