'use client';

import { LIMITS } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import enquiry from '../_enquiry/Enquiry.module.css';
import { whatOf } from '../_enquiry/enquiry-types';
import { VISIT_DAYS_SHOWN } from '../_enquiry/VisitDialog';
import { WhenPick } from '../_enquiry/WhenPick';
import type { OpenLine } from '../_find/find-types';
import { bookWrong } from './customer-types';
import styles from './Customers.module.css';

/** "Site visit booking" (P4) for a customer of his own: which property, which day, what time. */
export function PlanDialog({ id, ok, onClose, onDone }: { id: string; ok: (at: string) => boolean; onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.book;
  const [places, setPlaces] = useState<OpenLine[] | null>(null);
  /** '' = another place, in words. */
  const [listingId, setListingId] = useState('');
  const [place, setPlace] = useState('');
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void api<OpenLine[]>('/broker/customers/places').then((res) => {
      if (res.ok) setPlaces(res.data);
      if (res.ok && res.data[0]) setListingId(res.data[0].id);
    });
  }, []);
  const chosen = places?.find((p) => p.id === listingId);
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/broker/customers/${id}/visits`, { method: 'POST', body: { at, listingId: listingId || null, place: listingId ? null : place.trim() } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(bookWrong(res.error.code, t.wrong));
  };
  return (
    <DialogFrame title={t.plan} busy={busy} error={error} onClose={onClose}>
      <p className={enquiry.askName}>{t.where}</p>
      <div className={styles.where}>
        {places && places.length > 0 ? (
          <SelectBox label={t.where} text={chosen ? whatOf(chosen, messages, locale) : t.otherPlace} value={listingId} options={[...places.map((p) => ({ value: p.id, label: whatOf(p, messages, locale) })), { value: '', label: t.otherPlace }]} onChange={setListingId} />
        ) : null}
        {listingId ? null : <TextField label={t.placeWords} value={place} maxLength={LIMITS.note} autoComplete="off" placeholder={t.placePh} onChange={(e) => setPlace(e.target.value)} />}
      </div>
      <WhenPick days={VISIT_DAYS_SHOWN} ok={ok} onChange={setAt} />
      <Button fullWidth disabled={busy || at === null || (!listingId && place.trim() === '')} aria-busy={busy} onClick={() => void send()}>
        {t.planSave}
      </Button>
    </DialogFrame>
  );
}
