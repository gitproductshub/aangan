'use client';

import { LIMITS } from '@aangan/validation';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { TALK } from '../../../lib/page-icons';
import { DialogFrame } from '../_admin/DialogFrame';
import { useRefresh } from '../_admin/useRefresh';
import { wrongText } from './enquiry-types';
import styles from './Enquiry.module.css';

/** "Auto-reply template" (Common p3): the owner writes it once, everybody who asks reads it beside his number. */
export function ReplyCard() {
  const { messages } = usePreferences();
  const t = messages.enquiry;
  const toast = useToast();
  const [text, setText] = useState<string | null | undefined>(undefined);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await api<{ text: string | null }>('/enquiries/auto-reply');
    if (res.ok) setText(res.data.text);
  }, []);
  useRefresh(load);
  if (text === undefined) return null;
  const close = () => {
    setDraft(null);
    setError(null);
  };
  const save = async () => {
    if (draft === null) return;
    setBusy(true);
    const res = await api('/enquiries/auto-reply', { method: 'POST', body: { text: draft } });
    setBusy(false);
    if (!res.ok) return setError(wrongText(res.error.code, t.wrong));
    close();
    toast(t.replySaved);
    void load();
  };
  return (
    <section className={styles.reply} aria-label={t.reply}>
      <span className={styles.replyMark}>
        <Icon path={TALK} size={20} strokeWidth={1.9} />
      </span>
      <div className={styles.replyText}>
        <b>{t.reply}</b>
        <p>{text ?? t.replyNone}</p>
      </div>
      <Button size="sm" variant="outline" onClick={() => setDraft(text ?? '')}>
        {text ? t.replyChange : t.replyWrite}
      </Button>
      {draft !== null ? (
        <DialogFrame title={t.reply} busy={busy} error={error} onClose={close}>
          <TextArea label={t.reply} rows={3} data-first value={draft} placeholder={t.replyPh} maxLength={LIMITS.note} autoComplete="off" onChange={(e) => setDraft(e.target.value)} />
          <Button fullWidth disabled={busy || draft.trim() === (text ?? '')} aria-busy={busy} onClick={() => void save()}>
            {messages.listings.limitSave}
          </Button>
        </DialogFrame>
      ) : null}
    </section>
  );
}
