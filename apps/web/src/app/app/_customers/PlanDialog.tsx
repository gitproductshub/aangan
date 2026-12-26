'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import enquiry from '../_enquiry/Enquiry.module.css';
import { VISIT_DAYS_SHOWN } from '../_enquiry/VisitDialog';
import { WhenPick } from '../_enquiry/WhenPick';
import { bookWrong } from './customer-types';
import styles from './Customers.module.css';
import { isPlaced, NOWHERE, placeOf, PlacePick, type Where } from './PlacePick';

/** "Site visit booking" (P4) for a customer of his own: which property, which day, what time. */
export function PlanDialog({ id, ok, onClose, onDone }: { id: string; ok: (at: string) => boolean; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.book;
  const [where, setWhere] = useState<Where>(NOWHERE);
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/broker/customers/${id}/visits`, { method: 'POST', body: { at, ...placeOf(where) } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(bookWrong(res.error.code, t.wrong));
  };
  return (
    <DialogFrame title={t.plan} busy={busy} error={error} onClose={onClose}>
      <p className={enquiry.askName}>{t.where}</p>
      <div className={styles.where}>
        <PlacePick label={t.where} words={t.placeWords} first value={where} onChange={setWhere} />
      </div>
      <WhenPick days={VISIT_DAYS_SHOWN} ok={ok} onChange={setAt} />
      <Button fullWidth disabled={busy || at === null || !isPlaced(where)} aria-busy={busy} onClick={() => void send()}>
        {t.planSave}
      </Button>
    </DialogFrame>
  );
}
