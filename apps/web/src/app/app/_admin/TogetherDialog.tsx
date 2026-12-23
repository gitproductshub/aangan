'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import settings from '../Settings.module.css';
import styles from './Admin.module.css';
import { DialogFrame } from './DialogFrame';
import { fitting, type MemberRow } from './member-types';
import { ReasonDialog } from './ReasonDialog';

type Action = 'reject' | 'suspend' | 'block' | 'restore';

/**
 * Bulk actions of the Members list (Phase 2.2): first what to do with the ticked members, then one reason for all. Each
 * button says how many it changes; one that fits nobody is not there (owner, 23/12/2026).
 */
export function TogetherDialog({ members, onClose, onDone }: { members: MemberRow[]; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.admin;
  const toast = useToast();
  const [action, setAction] = useState<Action | null>(null);

  if (action) {
    const changing = fitting(members, action);
    const one = changing.length === 1 ? changing[0] : undefined;
    return (
      <ReasonDialog
        title={one ? fill(t[`${action}Title`], { name: one.fullName }) : fill(t[`${action}Many`], { n: changing.length })}
        sub={action === 'reject' && changing.length < members.length ? t.rejectManySub : t[`${action}Sub`]}
        button={t[action]}
        danger={action === 'suspend' || action === 'block'}
        askDays={action === 'suspend'}
        send={(reason, days) => api<{ done: number; skipped: number }>('/admin/members/together', { method: 'POST', body: { ids: changing.map((m) => m.id), action, reason, days } })}
        onClose={onClose}
        onDone={({ done, skipped }) => {
          toast([done > 0 ? `${t.done[`member.${action}`]}: ${done}` : '', skipped > 0 ? fill(t.skippedMany, { n: skipped }) : ''].filter(Boolean).join(' · '));
          onDone();
        }}
      />
    );
  }
  return (
    <DialogFrame title={`${t.chooseAction} · ${fill(t.selected, { n: members.length })}`} busy={false} error={null} onClose={onClose}>
      <div className={styles.stack}>
        {(['reject', 'suspend', 'block', 'restore'] as const).map((a) => {
          const n = fitting(members, a).length;
          if (n === 0) return null;
          return a === 'suspend' || a === 'block' ? (
            <button key={a} type="button" data-first className={settings.logout} onClick={() => setAction(a)}>
              {`${t[a]} (${n})`}
            </button>
          ) : (
            <Button key={a} data-first variant="outline" fullWidth onClick={() => setAction(a)}>
              {`${t[a]} (${n})`}
            </Button>
          );
        })}
      </div>
    </DialogFrame>
  );
}
