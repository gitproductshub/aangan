'use client';

import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { AskCard } from './AskCard';
import { failText } from './property-errors';
import styles from './Property.module.css';
import { useRemoved } from './useUndo';

export const BIN = 'M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3';
export const PEN = 'M4 20h4l10.5-10.5a2.828 2.828 0 1 0-4-4L4 16v4M13.5 6.5l4 4';

/** The bin on the card of a draft, on Home and in the list (owner, 25/12/2026): asks once, then the draft is gone; "Undo" for some seconds. */
export function DeleteDraft({ id, name, onGone }: { id: string; /** Which one, for a screen reader. */ name: string; onGone: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.property;
  const removed = useRemoved();
  const [asking, setAsking] = useState(false);
  const remove = async (): Promise<string | null> => {
    const res = await api<{ undo: boolean }>(`/my-listings/${id}/remove`, { method: 'POST', body: {} });
    // Already deleted on another device: that is what was asked.
    if (!res.ok && res.error.code !== 'LISTING_GONE') return failText(res.error.code, messages);
    removed(id, res.ok && res.data.undo);
    setAsking(false);
    await onGone();
    return null;
  };
  return (
    <>
      <button type="button" className={styles.binButton} aria-label={`${t.remove}: ${name}`} aria-haspopup="dialog" onClick={() => setAsking(true)}>
        <Icon path={BIN} size={19} strokeWidth={1.9} />
      </button>
      {asking ? <AskCard danger {...t.draftAsk} button={t.remove} yes={remove} onClose={() => setAsking(false)} /> : null}
    </>
  );
}
