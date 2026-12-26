'use client';

import { useRef, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { smallPhoto } from '../../../lib/shrink';
import { upload } from '../../../lib/upload';
import { AskCard } from './AskCard';
import styles from './OnePicture.module.css';

export interface PictureWords {
  add: string;
  next: string;
  off: string;
  wait: string;
  saved: string;
  gone: string;
  ask: { title: string; sub: string };
}

/**
 * The buttons of one picture that stands for somebody (the photo of a broker, the logo and the banner of a company). It goes up at once, apart
 * from the rest of the form; taken away it can come back with "Undo".
 */
export function OnePicture({ path, picture, words: t, onChange, className }: { /** Of the API; `/remove` behind it takes it away. */ path: string; picture: string | null; words: PictureWords; onChange: () => Promise<void>; className?: string }) {
  const { messages } = usePreferences();
  const wrong = messages.brokerProfile;
  const toast = useToast();
  const box = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const send = async (file: Blob, done: string) => {
    setBusy(true);
    const res = await upload(path, await smallPhoto(file), () => undefined);
    if (res.ok) await onChange();
    setBusy(false);
    toast(res.ok ? done : res.error.code === 'FILE_NOT_PHOTO' ? wrong.notPhoto : wrong.photoFail);
  };
  const remove = async (): Promise<string | null> => {
    // Kept in this window for "Undo".
    const before = await fetch(picture ?? '')
      .then((r) => (r.ok ? r.blob() : null))
      .catch(() => null);
    const res = await api(`${path}/remove`, { method: 'POST', body: {} });
    if (!res.ok) return wrong.photoFail;
    await onChange();
    setAsking(false);
    toast(t.gone, before ? () => void send(before, messages.common.undone) : undefined);
    return null;
  };
  return (
    <div className={[styles.row, className].filter(Boolean).join(' ')}>
      <button type="button" disabled={busy} aria-busy={busy} onClick={() => box.current?.click()}>
        {busy ? t.wait : picture ? t.next : t.add}
      </button>
      {picture && !busy ? (
        <button type="button" className={styles.off} aria-label={t.ask.title.replace(/\?$/, '')} onClick={() => setAsking(true)}>
          {t.off}
        </button>
      ) : null}
      <input
        ref={box}
        type="file"
        accept="image/*"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // The same file may be chosen again.
          e.target.value = '';
          if (file) void send(file, t.saved);
        }}
      />
      {asking ? <AskCard danger {...t.ask} button={t.off} yes={remove} onClose={() => setAsking(false)} /> : null}
    </div>
  );
}
