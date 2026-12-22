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
import { adminErrorText, type WaitingRow } from './member-types';

/** "Approve selected" (owner, 22 Dec): one question for all chosen members, the same choice as for one. */
export function ApproveTogether({ members, onClose, onDone }: { members: WaitingRow[]; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.admin;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const demos = new Set(members.map((m) => m.demoDays).filter((d) => d !== null));
  const [only] = demos;
  const title = members.length === 1 ? fill(t.approveTitle, { name: members[0]?.fullName ?? '' }) : fill(t.approveManyTitle, { n: members.length });

  const send = async (as: 'demo' | 'active') => {
    setBusy(true);
    setError(null);
    const res = await api<{ approved: number; skipped: number }>('/admin/approvals/approve', { method: 'POST', body: { ids: members.map((m) => m.id), as } });
    setBusy(false);
    if (!res.ok) return setError(adminErrorText(messages, res));
    const { approved, skipped } = res.data;
    toast([approved > 0 ? fill(t.approvedMany, { n: approved }) : '', skipped > 0 ? fill(t.skippedMany, { n: skipped }) : ''].filter(Boolean).join(' · '));
    onDone();
  };

  return (
    <DialogFrame title={title} busy={busy} error={error} onClose={onClose}>
      <p className={dialog.how}>{demos.size > 1 ? t.approveManySub : t.approveSub}</p>
      <div className={styles.stack}>
        {only !== undefined ? (
          <Button data-first fullWidth disabled={busy} onClick={() => void send('demo')}>
            {demos.size === 1 ? fill(t.startDemo, { n: only }) : t.startDemos}
          </Button>
        ) : null}
        <Button data-first variant={only !== undefined ? 'outline' : 'primary'} fullWidth disabled={busy} onClick={() => void send('active')}>
          {t.makeActive}
        </Button>
      </div>
    </DialogFrame>
  );
}
