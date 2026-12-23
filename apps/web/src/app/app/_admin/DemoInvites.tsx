'use client';

import { useState } from 'react';
import { isInviteUses, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Badge, Chip } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import admin from './Admin.module.css';
import { DaysPick } from './DaysPick';
import styles from './Demo.module.css';
import { DEMO_ROLES, type DemoRole, INVITE_TONE, type InviteRow, inviteText, roleName } from './demo-types';
import { days as daysText } from './member-types';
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

/** Demo invites (P1 Demo): each code as a card with its link to copy; ended ones stay as a record. */
export function DemoInvites() {
  const { messages, locale } = usePreferences();
  const t = messages.demo;
  const toast = useToast();
  const [place, setPlace] = useState<Place>(FIRST);
  const [making, setMaking] = useState(false);
  const [ending, setEnding] = useState<InviteRow | null>(null);
  const list = useList<InviteRow>('/admin/demo/invites', place, setPlace);
  const copy = (invite: InviteRow) =>
    navigator.clipboard.writeText(`${window.location.origin}/invite?code=${invite.code}`).then(
      () => toast(t.copied),
      // Not allowed in this browser: the code on the card can still be read out or typed.
      () => toast(t.copyFail),
    );

  return (
    <>
      <Button className={styles.new} onClick={() => setMaking(true)}>
        {t.newInvite}
      </Button>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <EmptyState title={t.noInvites} sub={t.newInviteSub} />
      ) : (
        <>
          <ul className={styles.invites}>
            {list.items.map((i) => (
              <li key={i.id} className={styles.invite}>
                <div className={styles.inviteHead}>
                  <p className={styles.code}>{inviteText(i.code)}</p>
                  <Badge tone={INVITE_TONE[i.state]}>{t.inviteState[i.state]}</Badge>
                </div>
                <p className={styles.gives}>{fill(t.gives, { r: roleName(messages, i.role), d: daysText(i.days, locale) })}</p>
                <p className={styles.inviteSub}>
                  {fill(t.used, { a: i.uses, n: i.maxUses })} · {fill(t.worksTill, { d: dateText(i.expiresAt) })}
                  {i.note ? (
                    <>
                      <br />
                      {i.note}
                    </>
                  ) : null}
                </p>
                {i.state === 'OPEN' ? (
                  <div className={styles.inviteButtons}>
                    <button type="button" className={admin.small} onClick={() => void copy(i)}>
                      {t.copyLink}
                    </button>
                    <button type="button" className={admin.small} aria-label={`${t.endInvite}: ${inviteText(i.code)}`} onClick={() => setEnding(i)}>
                      {t.endInvite}
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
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
            void list.load();
          }}
        />
      ) : null}
    </>
  );
}
