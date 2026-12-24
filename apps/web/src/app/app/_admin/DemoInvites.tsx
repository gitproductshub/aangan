'use client';

import { type ReactNode, useState } from 'react';
import { isInviteUses, LIMITS } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { Button } from '../../../components/Button';
import { Badge, Chip } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { AddButton, ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { DaysPick } from './DaysPick';
import styles from './Demo.module.css';
import { DEMO_ROLES, type DemoRole, type InviteRow, inviteText, roleName } from './demo-types';
import { Fact, InfoCard, StateLine } from './InfoCard';
import { days as daysText } from './member-types';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';

/** A new invite: role, demo days, how many people, for how long the code works (P1 Demo). */
function NewInvite({ onClose, onDone }: { onClose: () => void; onDone: (invite: InviteRow) => void }) {
  const { messages } = usePreferences();
  const t = messages.demo;
  const [role, setRole] = useState<DemoRole>('BROKER');
  const [days, setDays] = useState<number | undefined>(15);
  const [uses, setUses] = useState('1');
  const [validDays, setValidDays] = useState<number | undefined>(7);
  const [note, setNote] = useState('');
  const maxUses = Number(uses);
  return (
    <ReasonDialog<InviteRow>
      title={t.newInvite}
      sub={t.newInviteSub}
      button={t.makeInvite}
      noReason
      blocked={days === undefined || validDays === undefined || !isInviteUses(maxUses)}
      send={() => api('/admin/demo/invites', { method: 'POST', body: { role, days, maxUses, validDays, ...(note.trim() ? { note } : {}) } })}
      onClose={onClose}
      onDone={onDone}
    >
      <div role="group" aria-label={messages.admin.role} className={styles.roles}>
        {DEMO_ROLES.map((r) => (
          <Chip key={r} selected={role === r} onClick={() => setRole(r)}>
            {roleName(messages, r)}
          </Chip>
        ))}
      </div>
      <DaysPick label={t.demoDays} value={days} onChange={setDays} />
      <DaysPick label={t.validFor} value={validDays} onChange={setValidDays} />
      <TextField
        label={t.people}
        value={uses}
        inputMode="numeric"
        autoComplete="off"
        onChange={(e) => setUses(e.target.value.replace(/\D/g, '').slice(0, 4))}
        error={uses !== '' && !isInviteUses(maxUses) ? t.peopleHint : undefined}
      />
      <TextField label={t.note} placeholder={t.notePh} value={note} maxLength={LIMITS.inviteNote} autoComplete="off" onChange={(e) => setNote(e.target.value)} />
    </ReasonDialog>
  );
}

const TICKET = 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM14 6.5v.01M14 10v.01M14 14v.01M14 17.5v.01';

/** Demo invites (P1 Demo): each code with its link to copy; ended ones stay as a record. */
export function DemoInvites({ tabs }: { tabs?: ReactNode }) {
  const { messages, locale } = usePreferences();
  const wide = useControlTable();
  const t = messages.demo;
  const toast = useToast();
  const [place, setPlace] = useState<Place>(FIRST);
  const [making, setMaking] = useState(false);
  const [ending, setEnding] = useState<InviteRow | null>(null);
  /** Phone: the invite in the card. */
  const [shown, setShown] = useState<InviteRow | null>(null);
  const list = useList<InviteRow>('/admin/demo/invites', place, setPlace);
  const copy = (invite: InviteRow) =>
    navigator.clipboard.writeText(`${window.location.origin}/invite?code=${invite.code}`).then(
      () => toast(t.copied),
      // Not allowed in this browser: the code on the card can still be read out or typed.
      () => toast(t.copyFail),
    );
  const dialogs = (
    <>
      {making ? (
        <NewInvite
          onClose={() => setMaking(false)}
          onDone={(invite) => {
            setMaking(false);
            setPlace(FIRST);
            void list.load();
            void copy(invite);
          }}
        />
      ) : null}
      {ending ? (
        <ReasonDialog
          title={t.endTitle}
          sub={t.endSub}
          button={t.endInvite}
          danger
          noReason
          send={() => api(`/admin/demo/invites/${ending.id}/end`, { method: 'POST', body: {} })}
          onClose={() => setEnding(null)}
          onDone={() => {
            setEnding(null);
            setShown(null);
            void list.load();
          }}
        />
      ) : null}
    </>
  );
  if (wide) {
    const c = messages.tables;
    const a = messages.admin;
    return (
      <>
        <ControlCard head={tabs} right={<AddButton text={t.newInvite} onClick={() => setMaking(true)} />}>
          <ControlTable
            list={list}
            empty={{ icon: TICKET, title: t.noInvites, sub: t.newInviteSub }}
            columns={[
              { label: c.code, cell: (i) => <NameCell square mark={<Icon path={TICKET} size={18} />} name={<span className={control.code}>{inviteText(i.code)}</span>} sub={i.note} /> },
              { label: a.role, width: 152, cell: (i) => <span className={members.role}>{roleName(messages, i.role)}</span> },
              { label: t.title, width: 152, cell: (i) => <span className={control.fact}>{daysText(i.days, locale)}</span> },
              { label: c.used, width: 152, cell: (i) => <span className={control.fact}>{fill(c.usedOf, { a: i.uses, n: i.maxUses })}</span> },
              { label: c.till, width: 160, cell: (i) => <span className={control.date}>{dateText(i.expiresAt)}</span> },
              {
                label: a.status,
                width: 128,
                cell: (i) => (
                  <Badge tone={i.state === 'OPEN' ? 'ok' : 'off'} className={members.dotted}>
                    {t.inviteState[i.state]}
                  </Badge>
                ),
              },
            ]}
            action={{
              label: a.action,
              width: 184,
              cell: (i) =>
                i.state === 'OPEN' ? (
                  <>
                    <RowButton text={t.copyLink} name={inviteText(i.code)} onClick={() => void copy(i)} />
                    <RowButton text={t.endInvite} name={inviteText(i.code)} onClick={() => setEnding(i)} />
                  </>
                ) : null,
            }}
          />
        </ControlCard>
        {dialogs}
      </>
    );
  }
  const stateOf = (i: InviteRow) => ({ tone: i.state === 'OPEN' ? ('ok' as const) : ('off' as const), text: t.inviteState[i.state] });
  const ticket = <Icon path={TICKET} size={18} />;
  return (
    <>
      <ControlLines
        list={list}
        add={<AddButton text={t.newInvite} onClick={() => setMaking(true)} />}
        empty={{ icon: TICKET, title: t.noInvites, sub: t.newInviteSub }}
        onOpen={setShown}
        line={(i) => ({
          mark: ticket,
          name: inviteText(i.code),
          code: true,
          badge: stateOf(i),
          sub: (
            <span className={members.lineSub}>
              <span className={members.lineRole}>{roleName(messages, i.role)}</span>
              <span className={lines.beside}>{fill(t.gives, { d: daysText(i.days, locale) })}</span>
            </span>
          ),
        })}
      />
      {shown && !ending ? (
        <InfoCard
          mark={ticket}
          name={inviteText(shown.code)}
          under={<StateLine {...stateOf(shown)} />}
          facts={
            <>
              <Fact label={messages.admin.role}>{roleName(messages, shown.role)}</Fact>
              <Fact label={t.demoDays}>{daysText(shown.days, locale)}</Fact>
              <Fact label={messages.tables.used}>{fill(messages.tables.usedOf, { a: shown.uses, n: shown.maxUses })}</Fact>
              <Fact label={messages.tables.till}>{dateText(shown.expiresAt)}</Fact>
              {shown.note ? <Fact label={messages.tables.note}>{shown.note}</Fact> : null}
            </>
          }
          buttons={
            shown.state === 'OPEN'
              ? [
                  <Button key="end" variant="secondary" fullWidth onClick={() => setEnding(shown)}>
                    {t.endInvite}
                  </Button>,
                  <Button key="copy" fullWidth onClick={() => void copy(shown)}>
                    {t.copyLink}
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
