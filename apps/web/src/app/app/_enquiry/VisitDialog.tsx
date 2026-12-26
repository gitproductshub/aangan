'use client';

import { isVisitTime } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import { wrongText } from './enquiry-types';
import { WhenPick } from './WhenPick';

/** Two weeks to tap; the server takes up to 30 days. */
export const VISIT_DAYS_SHOWN = 14;

/** A day and a full hour for a visit. */
export function VisitDialog({ id, title, onClose, onDone }: { id: string; title: string; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/enquiries/${id}/visit`, { method: 'POST', body: { at } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(wrongText(res.error.code, messages.enquiry.wrong));
  };
  return (
    <DialogFrame title={title} busy={busy} error={error} onClose={onClose}>
      <WhenPick days={VISIT_DAYS_SHOWN} ok={isVisitTime} onChange={setAt} />
      <Button fullWidth disabled={busy || at === null} aria-busy={busy} onClick={() => void send()}>
        {messages.enquiry.visit.send}
      </Button>
    </DialogFrame>
  );
}
