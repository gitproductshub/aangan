'use client';

import { useState } from 'react';
import { isRera, LIMITS } from '@aangan/validation';
import { Badge } from '../../components/Chip';
import { usePreferences } from '../../components/PreferencesProvider';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/Toast';
import { fill } from '../../i18n/config';
import { api } from '../../lib/api';
import { ReasonDialog } from './_admin/ReasonDialog';
import { useMember } from './member-context';
import { ReraNumber } from './ReraNumber';
import styles from './Settings.module.css';

export interface Rera {
  /** The number with the badge. */
  verified: string | null;
  waiting: string | null;
  refused: { number: string; reason: string } | null;
}

/** The RERA line of Manage account (builder, developer): the number, its badge, and a new number to be checked (Phase 2.6). */
export function ReraRow({ rera, onChanged }: { rera: Rera; onChanged: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.rera;
  const { status } = useMember();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [number, setNumber] = useState('');
  const [touched, setTouched] = useState(false);
  const mayAsk = status === 'ACTIVE' || status === 'DEMO' || status === 'DEMO_EXPIRED';
  const shown = rera.verified ?? rera.waiting ?? rera.refused?.number;
  const note = rera.waiting && rera.verified ? fill(t.newWaits, { n: rera.waiting }) : !rera.waiting && rera.refused ? fill(messages.settings.phoneRefused, { r: rera.refused.reason }) : null;

  const takeBack = async () => {
    setBusy(true);
    const res = await api('/account/rera/take-back', { method: 'POST' });
    setBusy(false);
    toast(res.ok ? messages.settings.saved : messages.settings.failed);
    await onChanged();
  };

  return (
    <>
      <div className={styles.emailRow}>
        <p className={`${styles.fixed} ${styles.rera}`}>
          {t.number}
          <strong>{shown ? <ReraNumber value={shown} /> : t.notYet}</strong>
          {rera.verified ? <Badge tone="verified">{messages.admin.verified}</Badge> : rera.waiting ? <Badge tone="warn">{t.checking}</Badge> : null}
        </p>
        {rera.waiting ? (
          <button type="button" className={styles.change} disabled={busy} aria-label={t.back} onClick={() => void takeBack()}>
            {messages.common.cancel}
          </button>
        ) : mayAsk ? (
          <button type="button" className={styles.change} aria-label={t.askTitle} onClick={() => setAsking(true)}>
            {rera.verified || rera.refused ? messages.settings.emailChange : t.add}
          </button>
        ) : null}
      </div>
      {note ? <p className={styles.phoneNote}>{note}</p> : null}
      {asking ? (
        <ReasonDialog
          title={t.askTitle}
          sub={t.askSub}
          button={t.send}
          noReason
          blocked={!isRera(number)}
          send={() => api('/account/rera/ask', { method: 'POST', body: { number } })}
          onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            setNumber('');
            toast(t.sent);
            void onChanged();
          }}
        >
          <TextField
            label={t.number}
            value={number}
            placeholder={t.example}
            maxLength={LIMITS.rera}
            autoComplete="off"
            autoCapitalize="characters"
            onChange={(e) => setNumber(e.target.value)}
            onBlur={() => setTouched(true)}
            error={touched && number !== '' && !isRera(number) ? t.hint : undefined}
          />
        </ReasonDialog>
      ) : null}
    </>
  );
}
