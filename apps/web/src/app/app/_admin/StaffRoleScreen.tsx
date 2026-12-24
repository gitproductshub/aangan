'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cleanText, isRoleName, LIMITS, STAFF_RIGHTS, STAFF_SCOPES, type StaffRight } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import admin from './Admin.module.css';
import { staffRoleName } from './audit-text';
import { Choices } from './Choices';
import styles from './Control.module.css';
import type { StaffRole } from './control-types';
import demo from './Demo.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { TickBox } from './TickBox';

const LIST = '/app/settings/staff?tab=roles';
const EMPTY: Omit<StaffRole, 'id'> = { key: null, name: '', scope: 'OWN', rights: [], people: 0, standard: null };
type Group = 'members' | 'listings' | 'verify' | 'support' | 'content' | 'money';
const GROUP_OF: Record<string, Group> = { members: 'members', listings: 'listings', verify: 'verify', tickets: 'support', complaints: 'support', outreach: 'support', content: 'content', finance: 'money', reports: 'money' };
const GROUPS: Group[] = ['members', 'support', 'listings', 'verify', 'content', 'money'];
const inGroup = (g: Group) => STAFF_RIGHTS.filter((r) => GROUP_OF[r.split('.')[0] ?? ''] === g);

/** One staff role (P1 RBAC): its name, whose work it sees, and every right with a tick. `id` "new" = a role of his own. */
export function StaffRoleScreen({ id }: { id: string }) {
  const { messages } = usePreferences();
  const t = messages.staff;
  const router = useRouter();
  const toast = useToast();
  const [saved, setSaved] = useState<Omit<StaffRole, 'id'> | null>(id === 'new' ? EMPTY : null);
  const [draft, setDraft] = useState(EMPTY);
  const [state, setState] = useState<'ok' | 'failed' | 'gone'>('ok');
  const [touched, setTouched] = useState(false);
  const [asking, setAsking] = useState(false);
  const [tries, setTries] = useState(0);

  // Read once: a change by somebody else must not take away what is being ticked here.
  useEffect(() => {
    if (id === 'new') return;
    void api<StaffRole[]>('/admin/staff-roles').then((res) => {
      const role = res.ok ? res.data.find((r) => r.id === id) : undefined;
      setState(role ? 'ok' : res.ok ? 'gone' : 'failed');
      if (role) {
        setSaved(role);
        setDraft(role);
      }
    });
  }, [id, tries]);

  const changed =
    saved !== null &&
    (cleanText(draft.name) !== saved.name || draft.scope !== saved.scope || draft.rights.length !== saved.rights.length || draft.rights.some((r) => !saved.rights.includes(r)));
  useUnfinished(changed, 'page');

  const back = (
    <Link href={LIST} className={admin.back}>
      <Icon path={ICON.chevronLeft} size={18} />
      {t.title}
    </Link>
  );
  if (!saved) {
    return (
      <div className={demo.page}>
        {back}
        {state === 'failed' ? <LoadFailed onRetry={() => setTries((n) => n + 1)} /> : state === 'gone' ? <EmptyState title={t.gone} sub={messages.admin.changed} /> : <SkeletonList rows={5} label={messages.common.loading} />}
      </div>
    );
  }
  const onOff = (on: boolean) => (on ? messages.security.on : messages.security.off);
  const has = (r: StaffRight) => draft.rights.includes(r);
  const nameOk = isRoleName(draft.name);
  const { standard } = saved;
  const effect = saved.people > 0 ? fill(t.saveSub, { n: saved.people }) : t.saveNobody;
  const title = saved.key ? staffRoleName(messages, saved.key) : id === 'new' ? t.newRole : saved.name;

  return (
    <div className={demo.page}>
      {back}
      <div className={demo.columns}>
        <div className={demo.column}>
          <section className={settings.card} aria-label={title}>
            <p className={settings.heading}>{title}</p>
            {saved.key ? null : (
              <TextField
                label={t.roleName}
                value={draft.name}
                maxLength={LIMITS.roleName}
                autoComplete="off"
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                onBlur={() => setTouched(true)}
                error={touched && draft.name !== '' && !nameOk ? t.nameHint : undefined}
              />
            )}
            <p className={settings.heading}>{t.scope}</p>
            <Choices label={t.scope} value={draft.scope} options={STAFF_SCOPES.map((s) => ({ value: s, title: t.scopes[s][0] ?? '', sub: t.scopes[s][1] ?? '' }))} onChange={(scope) => setDraft({ ...draft, scope })} />
          </section>
          <section className={settings.card} aria-label={t.never}>
            <p className={settings.heading}>{t.never}</p>
            <p className={demo.note}>{t.neverSub}</p>
          </section>
        </div>
        <section className={settings.card} aria-label={t.may}>
          <p className={settings.heading}>{t.may}</p>
          <p className={settings.sub}>{t.ready}</p>
          {GROUPS.map((g) => (
            <div key={g} role="group" aria-label={t.groups[g]} className={styles.rightGroup}>
              <p className={styles.dayTitle}>{t.groups[g]}</p>
              <div className={styles.lines}>
                {inGroup(g).map((r) => (
                  <button key={r} type="button" role="checkbox" aria-checked={has(r)} className={styles.right} onClick={() => setDraft({ ...draft, rights: STAFF_RIGHTS.filter((x) => (x === r ? !has(r) : has(x))) })}>
                    <TickBox />
                    <span>{t.rights[r]}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          <Button fullWidth className={demo.save} disabled={!changed || !nameOk} onClick={() => setAsking(true)}>
            {t.save}
          </Button>
          {standard ? (
            <ResetToDefault
              sub={effect}
              lines={[
                ...(saved.scope === standard.scope ? [] : [{ label: t.scope, now: t.scopes[saved.scope][0] ?? '', standard: t.scopes[standard.scope][0] ?? '' }]),
                ...STAFF_RIGHTS.filter((r) => saved.rights.includes(r) !== standard.rights.includes(r)).map((r) => ({
                  label: t.rights[r],
                  now: onOff(saved.rights.includes(r)),
                  standard: onOff(standard.rights.includes(r)),
                })),
              ]}
              send={() => api(`/admin/staff-roles/${id}`, { method: 'POST', body: { name: saved.name, ...standard } })}
              onDone={() => {
                const now = { ...saved, ...standard };
                setSaved(now);
                setDraft(now);
              }}
            />
          ) : null}
        </section>
      </div>
      {asking ? (
        <ReasonDialog
          title={t.saveTitle}
          sub={effect}
          button={t.save}
          noReason
          send={() => api(id === 'new' ? '/admin/staff-roles' : `/admin/staff-roles/${id}`, { method: 'POST', body: { name: draft.name, scope: draft.scope, rights: draft.rights } })}
          onClose={() => setAsking(false)}
          onDone={() => {
            toast(messages.settings.saved);
            void endUnfinished().then(() => router.push(LIST));
          }}
        />
      ) : null}
    </div>
  );
}
