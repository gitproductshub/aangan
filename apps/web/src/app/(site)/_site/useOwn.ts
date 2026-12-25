'use client';

import { useEffect, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import type { OpenPage } from '../../app/_find/find-types';
import type { Member } from '../../app/member-context';
import { failText } from '../../app/_property/property-errors';

export type Own = Pick<OpenPage, 'saved' | 'mine' | 'asked'>;

/**
 * What a customer who is logged in here has to do with this property (Phase 4.5): his own, saved, asked already. It then also stands on top of
 * his "Recently viewed". null for a visitor and for the other roles. The page itself stays the one everybody sees.
 */
export function useOwn(id: string, loggedIn: boolean): { own: Own | null; save: () => void } {
  const { messages } = usePreferences();
  const toast = useToast();
  const [own, setOwn] = useState<Own | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!loggedIn) return;
    let here = true;
    void (async () => {
      const who = await api<{ member: Member | null }>('/auth/session');
      if (!here || !who.ok || who.data.member?.role !== 'CUSTOMER') return;
      const page = await api<OpenPage>(`/properties/${id}`);
      if (!here || !page.ok) return;
      setOwn(page.data);
      if (!page.data.mine) void api(`/properties/${id}/seen`, { method: 'POST', body: {} });
    })();
    return () => {
      here = false;
    };
  }, [id, loggedIn]);
  const save = async () => {
    if (!own || busy) return;
    const on = !own.saved;
    setBusy(true);
    setOwn({ ...own, saved: on });
    const res = await api(`/properties/${id}/save`, { method: 'POST', body: { on } });
    setBusy(false);
    if (!res.ok) setOwn(own);
    toast(res.ok ? (on ? messages.find.savedToast : messages.find.unsaved) : failText(res.error.code, messages));
  };
  return { own, save: () => void save() };
}
