'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { useMessages } from '../../../components/PreferencesProvider';
import { DialogFrame } from '../_admin/DialogFrame';
import dialog from '../Settings.module.css';
import styles from './Property.module.css';

/** One question before something is done: Cancel left, the answer right. `yes` gives the error line, or null when it is done. */
export function AskCard({ title, sub, button, danger = false, yes, onClose }: { title: string; sub: string; button: string; danger?: boolean; yes: () => Promise<string | null>; onClose: () => void }) {
  const cancel = useMessages().common.cancel;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    const wrong = await yes();
    if (wrong === null) return;
    setBusy(false);
    setError(wrong);
  };
  return (
    <DialogFrame title={title} danger={danger} busy={busy} error={error} onClose={onClose}>
      <p className={styles.askText}>{sub}</p>
      <div className={dialog.actions}>
        <button type="button" data-first className={dialog.cancel} disabled={busy} onClick={onClose}>
          {cancel}
        </button>
        {danger ? (
          <button type="button" className={dialog.delete} data-ready disabled={busy} aria-busy={busy} onClick={() => void go()}>
            {button}
          </button>
        ) : (
          <Button className={dialog.grow} disabled={busy} aria-busy={busy} onClick={() => void go()}>
            {button}
          </Button>
        )}
      </div>
    </DialogFrame>
  );
}
