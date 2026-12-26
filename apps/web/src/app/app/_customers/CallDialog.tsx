'use client';

import { isCallTime, LIMITS } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import enquiry from '../_enquiry/Enquiry.module.css';
import { WhenPick } from '../_enquiry/WhenPick';
import { bookWrong, type CustomerFull } from './customer-types';

/** A month of days to swipe; most calls are at 11. */
const DAYS = 31;
const HOUR = 11;

/** "I called": what was said and when to call again. Or only the reminder. */
export function CallDialog({ customer: c, called, onClose, onDone }: { customer: CustomerFull; called: boolean; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.book;
  const [note, setNote] = useState('');
  const [again, setAgain] = useState<'yes' | 'no'>('yes');
  const [at, setAt] = useState<string | null>(null);
  const [about, setAbout] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wants = !called || again === 'yes';
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/broker/customers/${c.id}/call`, { method: 'POST', body: { at: wants ? at : null, about: wants ? about.trim() || null : null, note: note.trim() || null, called } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(bookWrong(res.error.code, t.wrong));
  };
  return (
    <DialogFrame title={called ? t.called : t.remind} busy={busy} error={error} onClose={onClose}>
      {called ? (
        <>
          <TextArea label={t.said} rows={3} data-first value={note} placeholder={messages.enquiry.notePh} maxLength={LIMITS.note} autoComplete="off" onChange={(e) => setNote(e.target.value)} />
          <p className={enquiry.askName}>{t.again}</p>
          <div className={enquiry.how}>
            <OptionGroup
              label={t.again}
              options={[
                { value: 'yes', label: t.againYes },
                { value: 'no', label: t.againNo },
              ]}
              value={again}
              onChange={(next: 'yes' | 'no') => setAgain(next)}
            />
          </div>
        </>
      ) : null}
      {wants ? (
        <>
          <WhenPick days={DAYS} ok={isCallTime} start={HOUR} onChange={setAt} />
          {at ? <TextField label={t.about} value={about} maxLength={LIMITS.note} autoComplete="off" placeholder={t.aboutPh} onChange={(e) => setAbout(e.target.value)} /> : null}
        </>
      ) : null}
      <Button fullWidth disabled={busy || (wants && at === null)} aria-busy={busy} onClick={() => void send()}>
        {messages.listings.limitSave}
      </Button>
    </DialogFrame>
  );
}
