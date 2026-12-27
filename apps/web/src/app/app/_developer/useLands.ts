import type { LandFields } from '@aangan/validation';
import { useCallback, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { REFRESH_EVENT } from '../../../lib/live';
import { endUnfinished } from '../../../lib/unfinished';
import { type LandLine, landWrong } from './land-types';

/** One land of his own. */
export function useLand(id: string) {
  const [land, setLand] = useState<LandLine | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<LandLine>(`/developer/lands/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setLand(res.data);
  }, [id]);
  return { land, failed, load };
}

export const saveLand = (id: string | null, land: LandFields) => api<{ id: string }>(id ? `/developer/lands/${id}` : '/developer/lands', { method: 'POST', body: land });

/** Takes a land out; the message has "Undo". Gives the error line, or null when it is gone. */
export function useRemoveLand(leave: () => void): (id: string) => Promise<string | null> {
  const { messages } = usePreferences();
  const t = messages.lands;
  const toast = useToast();
  return async (id) => {
    const res = await api(`/developer/lands/${id}/remove`, { method: 'POST', body: {} });
    if (!res.ok) return landWrong(res.error.code, t);
    await endUnfinished();
    leave();
    toast(t.deleted, () => {
      void api(`/developer/lands/${id}/restore`, { method: 'POST', body: {} }).then((back) => {
        toast(back.ok ? messages.common.undone : landWrong(back.error.code, t));
        window.dispatchEvent(new Event(REFRESH_EVENT));
      });
    });
    return null;
  };
}
