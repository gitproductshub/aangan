'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import settings from '../Settings.module.css';
import admin from './Admin.module.css';
import { adminErrorText } from './member-types';
import styles from './Policy.module.css';
import type { PolicyDraft } from './policy-types';

/** The English is saved, but Hindi and Gujarati did not come (service down): said plainly, with "Try again". */
export function TranslateAgain({ rev, onDone }: { rev: number; onDone: (draft: PolicyDraft) => void }) {
  const { messages } = usePreferences();
  const t = messages.policyEdit;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    const res = await api<PolicyDraft>('/admin/policy/draft/translate', { method: 'POST', body: { rev } });
    setBusy(false);
    if (!res.ok) return setError(adminErrorText(messages, res));
    toast(t.translated);
    onDone(res.data);
  };
  return (
    <div className={styles.buttons}>
      <p className={admin.flag}>{t.untranslatedSub}</p>
      <Button variant="outline" fullWidth disabled={busy} aria-busy={busy} onClick={() => void go()}>
        {busy ? messages.common.loading : t.tryAgain}
      </Button>
      {error ? <OneLine className={settings.error}>{error}</OneLine> : null}
    </div>
  );
}
