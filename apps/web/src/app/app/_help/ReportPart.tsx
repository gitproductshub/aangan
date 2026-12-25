'use client';

import { LIMITS, REPORT_REASONS, type ReportReason } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import property from '../_property/Property.module.css';
import dialog from '../Settings.module.css';
import styles from './Help.module.css';
import { helpWrong } from './help-types';

export const FLAG = 'M5 5a5 5 0 0 1 7 0a5 5 0 0 0 7 0v9a5 5 0 0 1-7 0a5 5 0 0 0-7 0zM5 21v-7';
const LEAST = 3;

/** At the end of a property: "Something wrong here?" (Common p3, V3-7). Only Aangan reads it. */
export function ReportPart({ listingId, reported, start = false, onDone }: { listingId: string; reported: boolean; /** Tapped on the website already. */ start?: boolean; onDone: () => void }) {
  const t = useMessages().help.report;
  const [asking, setAsking] = useState(start);
  if (reported) {
    return (
      <p className={`${property.lastCard} ${styles.reported}`}>
        <Icon path={FLAG} size={16} />
        {t.done}
      </p>
    );
  }
  return (
    <>
      <button type="button" className={`${property.lastCard} ${styles.report}`} aria-haspopup="dialog" onClick={() => setAsking(true)}>
        <Icon path={FLAG} size={17} />
        {t.open}
      </button>
      {asking ? <ReportDialog listingId={listingId} onClose={() => setAsking(false)} onDone={onDone} /> : null}
    </>
  );
}

function ReportDialog({ listingId, onClose, onDone }: { listingId: string; onClose: () => void; onDone: () => void }) {
  const messages = useMessages();
  const t = messages.help.report;
  const toast = useToast();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const words = note.trim();
  const ready = reason !== null && (words ? words.length >= LEAST : reason !== 'OTHER') && !busy;
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await api('/reports', { method: 'POST', body: { listingId, reason, ...(words && { note: words }) } });
    if (!res.ok) {
      setBusy(false);
      setError(helpWrong(res.error.code, messages.help.wrong, 0));
      return;
    }
    toast(t.sent);
    onClose();
    onDone();
  };
  return (
    <DialogFrame title={t.title} busy={busy} error={error} onClose={onClose}>
      <p className={property.askText}>{t.sub}</p>
      <div role="group" aria-label={t.title} className={styles.reasons}>
        {REPORT_REASONS.map((r, i) => (
          <button key={r} type="button" data-first={i === 0 ? true : undefined} aria-pressed={reason === r} className={property.pick} disabled={busy} onClick={() => setReason(r)}>
            {t.reasons[r]}
          </button>
        ))}
      </div>
      {reason ? <TextArea label={reason === 'OTHER' ? t.wordsNeed : t.words} rows={2} style={{ minHeight: 72 }} value={note} maxLength={LIMITS.reason} autoComplete="off" disabled={busy} onChange={(e) => setNote(e.target.value)} /> : null}
      <div className={dialog.actions}>
        <button type="button" className={dialog.cancel} disabled={busy} onClick={onClose}>
          {messages.common.cancel}
        </button>
        <Button className={dialog.grow} disabled={!ready} aria-busy={busy} onClick={() => void send()}>
          {t.send}
        </Button>
      </div>
    </DialogFrame>
  );
}
