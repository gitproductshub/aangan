'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Captcha } from '../../../components/Captcha';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import property from '../_property/Property.module.css';
import { type EnquiryFull, wrongText } from './enquiry-types';
import styles from './Enquiry.module.css';

/** The first Call / WhatsApp / visit about a property (V3-4): what happens now, the check against robots (V5-25), then the number opens. */
export function AskDialog({ listingId, broker, onClose, onDone }: { listingId: string; broker: boolean; onClose: () => void; onDone: (enquiry: EnquiryFull) => void }) {
  const { messages } = usePreferences();
  const t = broker ? { ...messages.enquiry, ...messages.enquiry.ofBroker } : messages.enquiry;
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    const res = await api<EnquiryFull>('/enquiries', { method: 'POST', body: { listingId, captchaToken: token } });
    if (res.ok) return onDone(res.data);
    setBusy(false);
    setError(wrongText(res.error.code, t.wrong));
    // A token works only once.
    setToken(null);
    setRound((n) => n + 1);
  };
  return (
    <DialogFrame title={t.ask} busy={busy} error={error} onClose={onClose}>
      <p className={property.askText}>{t.sure}</p>
      <div className={styles.check}>
        <Captcha onToken={setToken} resetKey={round} />
      </div>
      <Button fullWidth disabled={busy || token === null} aria-busy={busy} onClick={() => void go()}>
        {t.openNumber}
      </Button>
    </DialogFrame>
  );
}
