'use client';

import { useState } from 'react';
import { isIndianMobile } from '@aangan/validation';
import { PhoneField } from '../../components/PhoneField';
import { usePreferences } from '../../components/PreferencesProvider';
import { useToast } from '../../components/Toast';
import { fill } from '../../i18n/config';
import { api } from '../../lib/api';
import { dateText } from '../../lib/date';
import { ReasonDialog } from './_admin/ReasonDialog';
import { useMember } from './member-context';
import styles from './Settings.module.css';

export interface PhoneChange {
  /** The new number (middle hidden) that waits for approval. */
  waiting: string | null;
  /** Why the last request was refused. */
  refused: string | null;
  /** Changed less than 90 days ago: from when it can be changed again. */
  nextAt: string | null;
}

/** The phone line of Manage account: the number, and a request for another one that Aangan approves (owner, 18 Dec 2026). */
export function PhoneRow({ phone, change, onChanged }: { phone: string; change: PhoneChange; onChanged: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.settings;
  const { status } = useMember();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState('');
  const mayAsk = (status === 'ACTIVE' || status === 'DEMO' || status === 'DEMO_EXPIRED') && !change.nextAt;
  const note = change.waiting
    ? fill(t.phoneWaiting, { p: change.waiting })
    : change.nextAt
      ? fill(t.phoneNext, { d: dateText(change.nextAt) })
      : change.refused
        ? fill(t.phoneRefused, { r: change.refused })
        : null;

  const takeBack = async () => {
    setBusy(true);
    const res = await api('/account/phone/take-back', { method: 'POST' });
    setBusy(false);
    toast(res.ok ? t.saved : t.failed);
    await onChanged();
  };

  return (
    <>
      <div className={styles.emailRow}>
        <p className={styles.fixed}>
          {t.phone}
          <strong>{phone}</strong>
        </p>
        {change.waiting ? (
          <button type="button" className={styles.change} disabled={busy} onClick={() => void takeBack()}>
            {t.phoneBack}
          </button>
        ) : mayAsk ? (
          <button type="button" className={styles.change} aria-label={t.phoneTitle} onClick={() => setAsking(true)}>
            {t.emailChange}
          </button>
        ) : null}
      </div>
      {note ? <p className={styles.phoneNote}>{note}</p> : null}
      {asking ? (
        <ReasonDialog
          title={t.phoneTitle}
          sub={`${t.phoneSub} ${t.phoneOnce}`}
          button={t.phoneSend}
          noReason
          blocked={!isIndianMobile(next)}
          send={() => api('/account/phone/ask', { method: 'POST', body: { phone: next } })}
          onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            setNext('');
            toast(t.phoneSent);
            void onChanged();
          }}
        >
          <PhoneField label={t.phoneNew} value={next} autoComplete="off" onChange={setNext} />
        </ReasonDialog>
      ) : null}
    </>
  );
}
