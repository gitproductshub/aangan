'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import dialog from '../Settings.module.css';
import styles from './Admin.module.css';
import { DialogFrame } from './DialogFrame';
import { adminErrorText } from './member-types';
import { ReasonDialog } from './ReasonDialog';

export type MemberAction = 'approve' | 'reject' | 'suspend' | 'block' | 'restore';

/** One decision about a member: approve (demo or open), or reject / suspend / block / open again with a reason. */
export function ActionDialog({
  action,
  member,
  onClose,
  onDone,
}: {
  action: MemberAction;
  member: { id: string; fullName: string; demoDays: number | null };
  onClose: () => void;
  onDone: () => void;
}) {
  const { messages } = usePreferences();
  const t = messages.admin;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = fill(t[`${action}Title`], { name: member.fullName });
  const send = (body: object) => api(`/admin/members/${member.id}/${action}`, { method: 'POST', body });
  const done = () => {
    toast({ name: member.fullName, text: t.done[`member.${action}`] });
    onDone();
  };

  if (action !== 'approve') {
    return (
      <ReasonDialog
        title={title}
        sub={t[`${action}Sub`]}
        button={t[action]}
        danger={action === 'block' || action === 'suspend'}
        askDays={action === 'suspend'}
        send={(reason, days) => send({ reason, days })}
        onClose={onClose}
        onDone={done}
      />
    );
  }

  const approve = async (as: 'demo' | 'active') => {
    setBusy(true);
    setError(null);
    const res = await send({ as });
    setBusy(false);
    if (res.ok) return done();
    setError(adminErrorText(messages, res));
  };
  return (
    <DialogFrame title={title} busy={busy} error={error} onClose={onClose}>
      <p className={dialog.how}>{t.approveSub}</p>
      <div className={styles.stack}>
        {member.demoDays !== null ? (
          <Button data-first fullWidth disabled={busy} onClick={() => void approve('demo')}>
            {fill(t.startDemo, { n: member.demoDays })}
          </Button>
        ) : null}
        <Button data-first variant={member.demoDays !== null ? 'outline' : 'primary'} fullWidth disabled={busy} onClick={() => void approve('active')}>
          {t.makeActive}
        </Button>
      </div>
    </DialogFrame>
  );
}
