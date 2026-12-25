'use client';

import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { failText } from '../_property/property-errors';
import { Act } from '../_property/PropertyView';
import styles from './Find.module.css';
import { useKeep } from './useKeep';

export const HEART = 'M19.5 12.572l-7.5 7.428l-7.5-7.428a5 5 0 1 1 7.5-6.566a5 5 0 1 1 7.5 6.572';

/** Saved or not: at once on the screen; when the server says no it goes back and says so. */
function useSaved(id: string, saved: boolean) {
  const { messages } = usePreferences();
  const toast = useToast();
  const { saved: keepSaved } = useKeep();
  const [mine, setMine] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const on = mine ?? saved;
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setMine(!on);
    const res = await api(`/properties/${id}/save`, { method: 'POST', body: { on: !on } });
    setBusy(false);
    if (res.ok) void keepSaved(id, !on);
    else setMine(on);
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
  const t = usePreferences().messages.find;
  const { on, toggle } = useSaved(id, saved);
  return (
    <div className={on ? styles.isSaved : undefined}>
      <Act icon={HEART} text={on ? t.isSaved : t.save} onClick={toggle} />
    </div>
  );
}
