'use client';

import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import control from '../_admin/Control.module.css';
import { ControlLines } from '../_admin/ControlLines';
import { AddButton, ControlCard, ControlTable, NameCell, RowButton, useControlTable } from '../_admin/ControlTable';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import members from '../_admin/Members.module.css';
import { PERSON } from '../_admin/MembersTop';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useMember } from '../member-context';
import { AskCard } from '../_property/AskCard';
import units from '../_projects/Units.module.css';
import { AddCard, RoleCard } from './TeamCards';
import styles from './Team.module.css';
import { TEAM_TONE, teamFail, type TeamLine } from './team-types';

/** The team of the company (P2 "Team users"; Phase 6.4): who works here, as what, and who has not come yet. The owner and his managers. */
export function TeamScreen() {
  const { messages } = usePreferences();
  const t = messages.myTeam;
  const member = useMember();
  const owner = !member.team;
  const toast = useToast();
  const wide = useControlTable();
  const [place, setPlace] = useState<Place>(FIRST);
  const [open, setOpen] = useState<{ what: 'add' } | { what: 'card' | 'role' | 'remove'; person: TeamLine } | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useList<TeamLine>('/builder/team', place, setPlace);
  const done = (name: string, text: string) => {
    setOpen(null);
    toast({ name, text });
    void list.load();
  };
  const sentText = (sent: boolean, good: string) => (sent ? good : member.test ? t.testMail : t.noMail);
  const again = async (person: TeamLine) => {
    setBusy(true);
    const res = await api<{ sent: boolean }>(`/builder/team/${person.id}/again`, { method: 'POST', body: {} });
    setBusy(false);
    if (res.ok) return done(person.name, sentText(res.data.sent, t.sent));
    toast(teamFail(res.error.code, messages));
    void list.load();
  };
  const remove = async (person: TeamLine): Promise<string | null> => {
    const res = await api(`/builder/team/${person.id}/remove`, { method: 'POST', body: {} });
    if (!res.ok) return teamFail(res.error.code, messages);
    done(person.name, person.state === 'IN' ? t.removed : t.takenBack);
    return null;
  };
  const you = (p: TeamLine) => (p.me ? <span className={control.you}>{messages.team.you}</span> : null);
  const add = <AddButton text={t.add} onClick={() => setOpen({ what: 'add' })} />;
  const empty = { icon: PERSON, title: t.none, sub: t.noneSub, action: add };
  const none = list.items?.length === 0;
  return (
    <div className={styles.page}>
      {wide ? (
        <ControlCard head={<h2 className={styles.title}>{owner ? t.head : t.headManager}</h2>} right={none ? null : add}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: messages.team.name, cell: (p) => <NameCell mark={initials(p.name)} name={<>{p.name}{you(p)}</>} sub={<span className={styles.mail} title={p.email || undefined}>{p.email || messages.switchPanel.account}</span>} /> },
              { label: messages.admin.role, width: 170, cell: (p) => <span className={members.role}>{t.roles[p.role]}</span> },
              { label: messages.admin.status, width: 190, cell: (p) => <Badge tone={TEAM_TONE[p.state]}>{t.state[p.state]}</Badge> },
              { label: messages.projects.units.since, width: 150, cell: (p) => dateText(p.since) },
            ]}
            action={{ label: messages.admin.action, width: 130, cell: (p) => (p.change ? <RowButton text={t.change} name={p.name} onClick={() => setOpen({ what: 'card', person: p })} /> : null) }}
          />
        </ControlCard>
      ) : (
        <ControlLines
          list={list}
          add={none ? undefined : add}
          empty={empty}
          onOpen={(person) => setOpen({ what: 'card', person })}
          line={(p) => ({
            mark: initials(p.name),
            name: p.name,
            chip: you(p),
            sub: (
              <span className={members.lineSub}>
                <span className={members.lineRole}>{t.roles[p.role]}</span>
              </span>
            ),
            third: <StateLine tone={TEAM_TONE[p.state]} text={t.state[p.state]} />,
          })}
        />
      )}
      {open?.what === 'add' ? <AddCard owner={owner} onClose={() => setOpen(null)} onDone={(name, sent) => done(name, sentText(sent, t.sent))} /> : null}
      {open?.what === 'card' ? (
        <InfoCard
          mark={initials(open.person.name)}
          name={open.person.name}
          under={<StateLine tone={TEAM_TONE[open.person.state]} text={t.state[open.person.state]} />}
          facts={
            <>
              <Fact label={messages.team.email}>{open.person.email || messages.switchPanel.account}</Fact>
              <Fact label={messages.admin.role}>{t.roles[open.person.role]}</Fact>
              <Fact label={open.person.state === 'IN' ? messages.projects.units.since : t.invitedOn}>{dateText(open.person.since)}</Fact>
            </>
          }
          onClose={() => setOpen(null)}
        >
          {open.person.change ? (
            <div className={units.cardActs}>
              {open.person.state === 'IN' ? null : (
                <button type="button" className={units.main} disabled={busy} aria-busy={busy} onClick={() => void again(open.person)}>
                  {t.again}
                </button>
              )}
              {owner ? (
                <button type="button" className={units.other} disabled={busy} onClick={() => setOpen({ what: 'role', person: open.person })}>
                  {t.changeRole}
                </button>
              ) : null}
              <button type="button" className={`${units.other} ${units.red}`} disabled={busy} onClick={() => setOpen({ what: 'remove', person: open.person })}>
                {open.person.state === 'IN' ? t.remove : t.takeBack}
              </button>
            </div>
          ) : null}
        </InfoCard>
      ) : null}
      {open?.what === 'role' ? <RoleCard person={open.person} onClose={() => setOpen(null)} onDone={() => done(open.person.name, t.changed)} /> : null}
      {open?.what === 'remove' ? (
        open.person.state === 'IN' ? (
          <AskCard danger title={fill(t.ask[0] ?? '', { n: open.person.name })} sub={t.ask[1] ?? ''} button={t.remove} yes={() => remove(open.person)} onClose={() => setOpen(null)} />
        ) : (
          <AskCard danger title={fill(t.askBack[0] ?? '', { n: open.person.name })} sub={t.askBack[1] ?? ''} button={t.takeBack} yes={() => remove(open.person)} onClose={() => setOpen(null)} />
        )
      ) : null}
    </div>
  );
}
