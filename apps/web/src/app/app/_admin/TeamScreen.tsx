'use client';

import { useState } from 'react';
import { isEmail, isFullName, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { EmailField } from '../../../components/EmailField';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import admin from './Admin.module.css';
import { BackToSettings } from './BackToSettings';
import styles from './Control.module.css';
import type { TeamRow } from './control-types';
import demo from './Demo.module.css';
import { whenText } from './member-types';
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
  const list = useList<TeamRow>('/admin/team', place, setPlace);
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
              <li key={p.id} className={demo.invite}>
                <div className={styles.person}>
                  <span className={admin.avatar} aria-hidden="true">
                    {initials(p.fullName)}
                  </span>
                  <div className={styles.personText}>
                    <p className={styles.personName}>
                      {p.fullName}
                      {p.me ? <span className={styles.you}>{t.you}</span> : null}
                    </p>
                    <p className={styles.personMail}>{p.email}</p>
                  </div>
                </div>
                <p className={demo.inviteSub}>
                  {p.lastSeenAt ? fill(t.last, { t: whenText(messages.admin, p.lastSeenAt) }) : t.never} · {fill(t.since, { d: dateText(p.createdAt) })}
                  {p.lastSeenAt && !p.twoFactorOn ? (
                    <>
                      <br />
                      {t.noTwo}
                    </>
                  ) : null}
                </p>
                <div className={styles.personFoot}>
                  <Badge tone={p.open ? 'ok' : 'bad'}>{p.open ? t.open : t.closed}</Badge>
                  {p.me ? null : (
                    <button type="button" className={admin.small} aria-label={`${p.open ? t.close : t.openAgain}: ${p.fullName}`} onClick={() => setChanging(p)}>
                      {p.open ? t.close : t.openAgain}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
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
    </div>
  );
}
