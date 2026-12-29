'use client';

import { LIMITS } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Captcha } from '../../../components/Captcha';
import { TextArea } from '../../../components/TextArea';
import type { Messages } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import property from '../_property/Property.module.css';
import { type EnquiryFull, wrongText } from './enquiry-types';
import styles from './Enquiry.module.css';

/** What an enquiry is about: one of these; `shopIds`: several shops at once (Home Setup Package, Phase 8.6). */
export type AskAbout = { listingId: string } | { projectId: string } | { shopId: string } | { shopIds: string[] };

/** The first Call / WhatsApp / visit about a property or a project, or to a shop (V3-4): what happens now, the check against robots (V5-25), then the number opens. */
export function AskDialog({ about, words: t, onClose, onDone }: { about: AskAbout; words: Messages['enquiry']; onClose: () => void; onDone: (asked: EnquiryFull[]) => void }) {
  const [need, setNeed] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    const res = await api<EnquiryFull | EnquiryFull[]>('shopIds' in about ? '/enquiries/home-setup' : '/enquiries', { method: 'POST', body: { ...about, ...(need.trim() && { words: need }), captchaToken: token } });
    if (res.ok) return onDone([res.data].flat());
    setBusy(false);
    setError(wrongText(res.error.code, t.wrong));
    // A token works only once.
    setToken(null);
    setRound((n) => n + 1);
  };
  return (
    <DialogFrame title={t.ask} busy={busy} error={error} onClose={onClose}>
      <p className={property.askText}>{t.sure}</p>
      {'shopId' in about || 'shopIds' in about ? (
        <div className={styles.need}>
          <TextArea label={t.ofShop.need} rows={3} style={{ minHeight: 88 }} value={need} placeholder={t.ofShop.needPh} help={t.ofShop.needSub} maxLength={LIMITS.note} autoComplete="off" onChange={(e) => setNeed(e.target.value)} />
        </div>
      ) : null}
      <div className={styles.check}>
        <Captcha onToken={setToken} resetKey={round} />
      </div>
      <Button fullWidth disabled={busy || token === null} aria-busy={busy} onClick={() => void go()}>
        {t.openNumber}
      </Button>
    </DialogFrame>
  );
}
