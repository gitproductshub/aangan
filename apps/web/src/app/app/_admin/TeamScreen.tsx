'use client';

import { useState } from 'react';
import { isEmail, isFullName, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { EmailField } from '../../../components/EmailField';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { BackToSettings } from './BackToSettings';
import type { TeamRow } from './control-types';
import lines from './ControlLines.module.css';
import { AddButton, ControlCard, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import demo from './Demo.module.css';
import members from './Members.module.css';
import { PERSON } from './MembersTop';
import { PeopleTable } from './PeopleTable';
import { PersonLines } from './PersonLines';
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
  /** Phone: the person in the card. */
  const [shown, setShown] = useState<TeamRow | null>(null);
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
            setShown(null);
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
    <div className={lines.page}>
      <BackToSettings />
      <PersonLines
        list={list}
        add={<AddButton text={t.add} onClick={() => setAdding(true)} />}
        empty={{ title: messages.admin.noneTitle }}
        shown={changing ? null : shown}
        onShow={setShown}
        button={(p) =>
          p.me ? null : (
            <Button key="access" variant="secondary" fullWidth onClick={() => setChanging(p)}>
              {p.open ? t.close : t.openAgain}
            </Button>
          )
        }
      />
      {dialogs}
    </div>
  );
}
