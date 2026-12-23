'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { isEmail, isFullName, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { EmailField } from '../../../components/EmailField';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import admin from './Admin.module.css';
import { staffRoleName } from './audit-text';
import { BackToSettings } from './BackToSettings';
import { Choices } from './Choices';
import styles from './Control.module.css';
import type { StaffRole, TeamRow } from './control-types';
import demo from './Demo.module.css';
import { PersonCard } from './PersonCard';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

function RolePick({ roles, value, onChange }: { roles: StaffRole[]; value: string; onChange: (id: string) => void }) {
  const { messages } = usePreferences();
  const t = messages.staff;
  const name = (r: StaffRole) => staffRoleName(messages, r.key ?? r.name);
  const chosen = roles.find((r) => r.id === value);
  return (
    <SelectBox
      className={styles.rolePick}
      label={t.role}
      text={chosen ? name(chosen) : t.pickRole}
      value={value}
      options={[...(chosen ? [] : [{ value: '', label: t.pickRole }]), ...roles.map((r) => ({ value: r.id, label: name(r) }))]}
      onChange={onChange}
    />
  );
}

function AddDialog({ roles, onClose, onDone }: { roles: StaffRole[]; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.team;
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [touched, setTouched] = useState(false);
  return (
    <ReasonDialog
      title={messages.staff.add}
      sub={t.how}
      button={messages.staff.add}
      noReason
      blocked={!isFullName(fullName) || !isEmail(email) || roleId === ''}
      send={() => api('/admin/staff', { method: 'POST', body: { fullName, email, roleId } })}
      onClose={onClose}
      onDone={onDone}
    >
      <TextField
        label={t.name}
        value={fullName}
        maxLength={LIMITS.fullName}
        autoComplete="off"
        onChange={(e) => setFullName(e.target.value)}
        onBlur={() => setTouched(true)}
        error={touched && fullName !== '' && !isFullName(fullName) ? t.nameHint : undefined}
      />
      <EmailField label={t.email} value={email} autoComplete="off" onChange={setEmail} />
      <RolePick roles={roles} value={roleId} onChange={setRoleId} />
    </ReasonDialog>
  );
}

type Change = 'role' | 'reset' | 'close' | 'open';

/** One staff member: another role, two-step login again from the start, or access closed / opened. */
function ManageDialog({ person, roles, onClose, onDone }: { person: TeamRow; roles: StaffRole[]; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.staff;
  const [change, setChange] = useState<Change | null>(null);
  const [roleId, setRoleId] = useState(person.roleId ?? '');
  const options: Change[] = ['role', ...(person.twoFactorOn ? (['reset'] as const) : []), person.open ? 'close' : 'open'];
  const post = (path: string, body: object) => api(path, { method: 'POST', body });
  return (
    <ReasonDialog
      title={person.fullName}
      sub={t.manageSub}
      button={t.save}
      danger={change === 'close'}
      noReason={change === null || change === 'role'}
      blocked={change === null || (change === 'role' && (roleId === '' || roleId === person.roleId))}
      send={(reason) => {
        if (change === 'role') return post(`/admin/staff/${person.id}/role`, { roleId });
        if (change === 'reset') return post(`/admin/staff/${person.id}/two-factor-reset`, { reason });
        return post(`/admin/team/${person.id}/${change === 'close' ? 'close' : 'open'}`, { reason });
      }}
      onClose={onClose}
      onDone={onDone}
    >
      <Choices label={t.manage} value={change} options={options.map((c) => ({ value: c, title: t.changes[c][0] ?? '', sub: t.changes[c][1] ?? '' }))} onChange={setChange} />
      {change === 'role' ? <RolePick roles={roles} value={roleId} onChange={setRoleId} /> : null}
    </ReasonDialog>
  );
}

function People({ roles, reload }: { roles: StaffRole[]; reload: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.staff;
  const toast = useToast();
  const [place, setPlace] = useState<Place>(FIRST);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState<TeamRow | null>(null);
  const list = useList<TeamRow>('/admin/staff', place, setPlace);
  const done = (text: string) => {
    setAdding(false);
    setManaging(null);
    toast(text);
    void list.load();
    void reload();
  };
  const roleOf = (p: TeamRow) => {
    const role = roles.find((r) => r.id === p.roleId);
    return role ? staffRoleName(messages, role.key ?? role.name) : t.noRole;
  };
  return (
    <>
      <Button className={demo.new} onClick={() => setAdding(true)}>
        {t.add}
      </Button>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={2} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <EmptyState title={t.none} sub={t.noneSub} />
      ) : (
        <>
          <ul className={demo.invites}>
            {list.items.map((p) => (
              <PersonCard key={p.id} person={p} role={roleOf(p)}>
                <button type="button" className={admin.small} aria-label={`${t.manage}: ${p.fullName}`} onClick={() => setManaging(p)}>
                  {t.manage}
                </button>
              </PersonCard>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
      {adding ? <AddDialog roles={roles} onClose={() => setAdding(false)} onDone={() => done(messages.team.added)} /> : null}
      {managing ? <ManageDialog person={managing} roles={roles} onClose={() => setManaging(null)} onDone={() => done(messages.settings.saved)} /> : null}
    </>
  );
}

function Roles({ roles }: { roles: StaffRole[] }) {
  const { messages } = usePreferences();
  const t = messages.staff;
  return (
    <>
      <Link href="/app/settings/staff/new" className={demo.new}>
        <Button fullWidth tabIndex={-1}>
          {t.newRole}
        </Button>
      </Link>
      <p className={demo.converted}>{t.ready}</p>
      <ul className={demo.invites}>
        {roles.map((r) => (
          <li key={r.id}>
            <Link href={`/app/settings/staff/${r.id}`} className={`${demo.invite} ${styles.roleCard}`}>
              <span className={demo.inviteHead}>
                <span className={styles.personName}>{staffRoleName(messages, r.key ?? r.name)}</span>
                <Icon path={ICON.chevronRight} size={18} />
              </span>
              <span className={demo.inviteSub}>
                {t.scopes[r.scope][0]} · {fill(t.count, { n: r.rights.length })} · {fill(t.people, { n: r.people })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Super Admin > Settings > Staff (P1 RBAC, Phase 2.5): the people, and what each staff role may do. */
export function StaffScreen({ start }: { start: 'people' | 'roles' }) {
  const { messages } = usePreferences();
  const t = messages.staff;
  const [tab, setTab] = useState(start);
  const [roles, setRoles] = useState<StaffRole[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<StaffRole[]>('/admin/staff-roles');
    setFailed(!res.ok);
    if (res.ok) setRoles(res.data);
  }, []);
  useRefresh(load);
  return (
    <div className={demo.page}>
      <BackToSettings />
      <div className={demo.tabs}>
        <OptionGroup
          label={t.title}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'people', label: t.tabPeople },
            { value: 'roles', label: t.tabRoles },
          ]}
        />
      </div>
      {!roles ? (
        failed ? (
          <LoadFailed onRetry={() => void load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : tab === 'people' ? (
        <People roles={roles} reload={load} />
      ) : (
        <Roles roles={roles} />
      )}
    </div>
  );
}
