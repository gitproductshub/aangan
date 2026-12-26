'use client';

import { isEmail, isFullName, LIMITS, TEAM_ROLES, type TeamRole } from '@aangan/validation';
import { type FormEvent, useState } from 'react';
import { Button } from '../../../components/Button';
import { EmailField } from '../../../components/EmailField';
import { useMessages } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { Choices } from '../_admin/Choices';
import { DialogFrame } from '../_admin/DialogFrame';
import dialog from '../Settings.module.css';
import styles from './Team.module.css';
import { teamFail, type TeamLine } from './team-types';

function useRoles() {
  const t = useMessages().myTeam;
  return TEAM_ROLES.map((value) => ({ value, title: t.roles[value], sub: t.does[value] }));
}

/** "Add to the team": name, email and what the person may do; Aangan sends the link. A manager adds only Sales. */
export function AddCard({ owner, onClose, onDone }: { owner: boolean; onClose: () => void; onDone: (name: string, sent: boolean) => void }) {
  const messages = useMessages();
  const t = messages.myTeam;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeamRole | null>(owner ? null : 'SALES');
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const roles = useRoles();
  const ready = isFullName(name) && isEmail(email) && role !== null && !busy;
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    const res = await api<{ sent: boolean }>('/builder/team', { method: 'POST', body: { name, email, role } });
    if (res.ok) return onDone(name.trim(), res.data.sent);
    setBusy(false);
    setError(teamFail(res.error.code, messages));
  };
  return (
    <DialogFrame title={t.add} busy={busy} error={error} onClose={onClose}>
      <form className={styles.form} onSubmit={(e) => void send(e)} noValidate>
        <p className={styles.quiet}>{t.addSub}</p>
        <TextField label={messages.team.name} value={name} maxLength={LIMITS.fullName} autoComplete="off" onChange={(e) => setName(e.target.value)} onBlur={() => setLeft(true)} error={left && name !== '' && !isFullName(name) ? messages.team.nameHint : undefined} />
        <EmailField label={messages.team.email} value={email} autoComplete="off" onChange={setEmail} />
        <Choices label={messages.admin.role} value={role} options={owner ? roles : roles.filter((r) => r.value === 'SALES')} onChange={setRole} />
        <p className={styles.quiet}>{t.emailNote}</p>
        <Button type="submit" fullWidth disabled={!ready} aria-busy={busy}>
          {t.send}
        </Button>
      </form>
    </DialogFrame>
  );
}

/** Manager or Sales: works at once, also on the open screens of the person. */
export function RoleCard({ person, onClose, onDone }: { person: TeamLine; onClose: () => void; onDone: () => void }) {
  const messages = useMessages();
  const t = messages.myTeam;
  const [role, setRole] = useState<TeamRole>(person.role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/builder/team/${person.id}/role`, { method: 'POST', body: { role } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(teamFail(res.error.code, messages));
  };
  return (
    <DialogFrame title={fill(t.roleOf, { n: person.name })} busy={busy} error={error} onClose={onClose}>
      <Choices label={messages.admin.role} value={role} options={useRoles()} onChange={setRole} />
      <div className={dialog.actions}>
        <button type="button" className={dialog.cancel} disabled={busy} onClick={onClose}>
          {messages.common.cancel}
        </button>
        <Button className={dialog.grow} disabled={busy || role === person.role} aria-busy={busy} onClick={() => void save()}>
          {t.save}
        </Button>
      </div>
    </DialogFrame>
  );
}
