'use client';

import { useState } from 'react';
import { isEmail, isFullName, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { EmailField } from '../../../components/EmailField';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import admin from './Admin.module.css';
import { BackToSettings } from './BackToSettings';
import type { TeamRow } from './control-types';
import { AddButton, ControlCard, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import demo from './Demo.module.css';
import members from './Members.module.css';
import { PERSON } from './MembersTop';
import { PeopleTable } from './PeopleTable';
import { PersonCard } from './PersonCard';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';

function AddDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.team;
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  return (
    <ReasonDialog
      title={t.add}
      sub={t.addSub}
      button={t.add}
      noReason
      blocked={!isFullName(fullName) || !isEmail(email)}
      send={() => api('/admin/team/super-admins', { method: 'POST', body: { fullName, email } })}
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
      <p className={demo.note}>{t.how}</p>
    </ReasonDialog>
  );
}

/** Super Admin > Settings > Super Admins (Phase 2.4): who can open this panel; add one, close or open the access of another. */
export function TeamScreen() {
  const { messages } = usePreferences();
  const t = messages.team;
  const toast = useToast();
  const [place, setPlace] = useState<Place>(FIRST);
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState<TeamRow | null>(null);
  const wide = useControlTable();
  const list = useList<TeamRow>('/admin/team', place, setPlace);
  const dialogs = (
    <>
      {adding ? (
        <AddDialog
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            toast(t.added);
            void list.load();
          }}
        />
      ) : null}
      {changing ? (
        <ReasonDialog
          title={fill(changing.open ? t.closeTitle : t.openTitle, { name: changing.fullName })}
          sub={changing.open ? t.closeSub : t.openSub}
          button={changing.open ? t.close : t.openAgain}
          danger={changing.open}
          send={(reason) => api(`/admin/team/${changing.id}/${changing.open ? 'close' : 'open'}`, { method: 'POST', body: { reason } })}
          onClose={() => setChanging(null)}
          onDone={() => {
            setChanging(null);
            void list.load();
          }}
        />
      ) : null}
    </>
  );
  if (wide) {
    return (
      <div className={`${members.page} ${control.page}`}>
        <BackToSettings />
        <ControlCard head={<h2 className={control.title}>{t.title}</h2>} right={<AddButton text={t.add} onClick={() => setAdding(true)} />}>
          <PeopleTable
            list={list}
            empty={{ icon: PERSON, title: messages.admin.noneTitle }}
            widths={{ last: 208, since: 192, status: 168 }}
            action={(p) => (p.me ? null : <RowButton text={p.open ? t.close : t.openAgain} name={p.fullName} onClick={() => setChanging(p)} />)}
          />
        </ControlCard>
        {dialogs}
      </div>
    );
  }
  return (
    <div className={demo.page}>
      <BackToSettings />
      <Button className={demo.new} onClick={() => setAdding(true)}>
        {t.add}
      </Button>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={2} label={messages.common.loading} />
        )
      ) : (
        <>
          <ul className={demo.invites}>
            {list.items.map((p) => (
              <PersonCard key={p.id} person={p}>
                {p.me ? null : (
                  <button type="button" className={admin.small} aria-label={`${p.open ? t.close : t.openAgain}: ${p.fullName}`} onClick={() => setChanging(p)}>
                    {p.open ? t.close : t.openAgain}
                  </button>
                )}
              </PersonCard>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
      {dialogs}
    </div>
  );
}
