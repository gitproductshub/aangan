'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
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
import { initials } from '../../../lib/panel-nav';
import admin from './Admin.module.css';
import { staffRoleName } from './audit-text';
import { BackToSettings } from './BackToSettings';
import { Choices } from './Choices';
import { AddButton, AddText, ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import styles from './Control.module.css';
import type { StaffRole, TeamRow } from './control-types';
import demo from './Demo.module.css';
import members from './Members.module.css';
import { PERSON } from './MembersTop';
import { PeopleTable } from './PeopleTable';
import { PersonCard } from './PersonCard';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

const INFO = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 9h.01M11 12h1v4h1';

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

function People({ roles, reload, tabs }: { roles: StaffRole[]; reload: () => Promise<void>; tabs: ReactNode }) {
  const { messages } = usePreferences();
  const wide = useControlTable();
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
  const dialogs = (
    <>
      {adding ? <AddDialog roles={roles} onClose={() => setAdding(false)} onDone={() => done(messages.team.added)} /> : null}
      {managing ? <ManageDialog person={managing} roles={roles} onClose={() => setManaging(null)} onDone={() => done(messages.settings.saved)} /> : null}
    </>
  );
  if (wide) {
    return (
      <>
        <ControlCard head={tabs} right={<AddButton text={t.add} onClick={() => setAdding(true)} />}>
          <PeopleTable
            list={list}
            empty={{ icon: PERSON, title: t.none, sub: t.noneSub }}
            widths={{ last: 160, since: 152, status: 144 }}
            role={{ width: 192, text: roleOf }}
            action={(p) => <RowButton text={t.manage} name={p.fullName} onClick={() => setManaging(p)} />}
          />
        </ControlCard>
        {dialogs}
      </>
    );
  }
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
      {dialogs}
    </>
  );
}

function Roles({ roles, tabs }: { roles: StaffRole[]; tabs: ReactNode }) {
  const { messages } = usePreferences();
  const t = messages.staff;
  if (useControlTable()) {
    const c = messages.tables;
    const name = (r: StaffRole) => staffRoleName(messages, r.key ?? r.name);
    return (
      <ControlCard
        head={tabs}
        right={
          <Link href="/app/settings/staff/new" className={control.add}>
            <AddText text={t.newRole} />
          </Link>
        }
      >
        <div className={control.top}>
          <p className={control.info}>
            <Icon path={INFO} size={16} />
            {t.ready}
          </p>
        </div>
        <ControlTable
          list={{ items: roles, failed: false, load: () => undefined }}
          empty={{ icon: PERSON, title: t.none }}
          columns={[
            { label: t.role, cell: (r) => <NameCell mark={initials(name(r))} name={name(r)} /> },
            { label: c.sees, width: 208, cell: (r) => <span className={members.role}>{t.scopes[r.scope][0]}</span> },
            { label: c.rights, width: 160, cell: (r) => <span className={control.fact}>{r.rights.length}</span> },
            { label: t.tabPeople, width: 152, cell: (r) => <span className={control.fact}>{r.people}</span> },
          ]}
          action={{
            label: messages.admin.action,
            width: 120,
            cell: (r) => (
              <Link href={`/app/settings/staff/${r.id}`} className={`${members.go} ${members.goSmall}`} aria-label={name(r)}>
                <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
              </Link>
            ),
          }}
        />
      </ControlCard>
    );
  }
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
  const wide = useControlTable();
  const tabs = (
    <OptionGroup
      compact={wide}
      label={t.title}
      value={tab}
      onChange={setTab}
      options={[
        { value: 'people', label: t.tabPeople },
        { value: 'roles', label: t.tabRoles },
      ]}
    />
  );
  const waiting = failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  const open = !roles ? null : tab === 'people' ? <People roles={roles} reload={load} tabs={tabs} /> : <Roles roles={roles} tabs={tabs} />;
  if (wide) {
    return (
      <div className={`${members.page} ${control.page}`}>
        <BackToSettings />
        {open ?? (
          <ControlCard head={tabs}>
            <div className={control.body}>{waiting}</div>
          </ControlCard>
        )}
      </div>
    );
  }
  return (
    <div className={demo.page}>
      <BackToSettings />
      <div className={demo.tabs}>
        {tabs}
      </div>
      {open ?? waiting}
    </div>
  );
}
