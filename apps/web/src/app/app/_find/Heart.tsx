'use client';

import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { useMember } from '../member-context';
import { failText } from '../_property/property-errors';
import styles from './Find.module.css';
import { useKeep } from './useKeep';

export const HEART = 'M19.5 12.572l-7.5 7.428l-7.5-7.428a5 5 0 1 1 7.5-6.566a5 5 0 1 1 7.5 6.572';

/** What was just tapped: the list behind may be asked before the save has arrived (he went back at once), and would show the old heart. */
const justNow = new Map<string, { on: boolean; at: number }>();
const FRESH_MS = 30_000;
const tapped = (key: string): boolean | null => {
  const last = justNow.get(key);
  return last && Date.now() - last.at < FRESH_MS ? last.on : null;
};

/** Saved or not: at once on the screen; when the server says no it goes back and says so. */
function useSaved(id: string, saved: boolean) {
  const { messages } = usePreferences();
  const toast = useToast();
  const { saved: keepSaved } = useKeep();
  const { id: memberId } = useMember();
  const key = `${memberId}:${id}`;
  const [mine, setMine] = useState(() => tapped(key));
  const [busy, setBusy] = useState(false);
  const on = mine ?? saved;
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setMine(!on);
    justNow.set(key, { on: !on, at: Date.now() });
    const res = await api(`/properties/${id}/save`, { method: 'POST', body: { on: !on } });
    setBusy(false);
    if (res.ok) void keepSaved(id, !on);
    else {
      setMine(on);
      justNow.delete(key);
    }
    toast(res.ok ? (on ? messages.find.unsaved : messages.find.savedToast) : failText(res.error.code, messages));
  };
  return { on, toggle: () => void toggle() };
}

/** The heart in the corner of a card. */
export function Heart({ id, saved, name }: { id: string; saved: boolean; name: string }) {
  const t = usePreferences().messages.find;
  const { on, toggle } = useSaved(id, saved);
  return (
    <button type="button" aria-pressed={on} aria-label={`${t.save}: ${name}`} className={styles.heart} onClick={toggle}>
      <Icon path={HEART} size={20} strokeWidth={2} />
    </button>
  );
}

/** The same as a button of the property page. */
export function SaveButton({ id, saved }: { id: string; saved: boolean }) {
  const { find, site } = usePreferences().messages;
  const { on, toggle } = useSaved(id, saved);
  return (
    <button type="button" aria-pressed={on} onClick={toggle}>
      {on ? `♥ ${find.isSaved}` : `♡ ${site.one.save}`}
    </button>
  );
}
