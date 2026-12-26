import { useCallback, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { REFRESH_EVENT } from '../../../lib/live';
import { endUnfinished } from '../../../lib/unfinished';
import { diaryWrong } from './diary-types';

/** Every open screen reads again, also the number at the menu. */
const readAgain = () => window.dispatchEvent(new Event(REFRESH_EVENT));

/** Takes one thing out of the diary (`path`: "notes/<id>"); the message has "Undo". `leave`: its own page is open, which goes to the list. Gives the error line, or null when it is gone. */
export function useRemove(): (path: string, leave?: () => void) => Promise<string | null> {
  const { messages } = usePreferences();
  const t = messages.diary;
  const toast = useToast();
  return async (path, leave) => {
    const res = await api(`/broker/diary/${path}/remove`, { method: 'POST', body: {} });
    if (!res.ok) return diaryWrong(res.error.code, t.wrong);
    if (leave) {
      await endUnfinished();
      leave();
    } else readAgain();
    toast(t.deleted, () => {
      void api(`/broker/diary/${path}/restore`, { method: 'POST', body: {} }).then((back) => {
        toast(back.ok ? messages.common.undone : diaryWrong(back.error.code, t.wrong));
        readAgain();
      });
    });
    return null;
  };
}

/** One contact or property: what is shown of it is up to the page. */
export function useOne<T>(path: string) {
  const [one, setOne] = useState<T | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<T>(`/broker/diary/${path}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setOne(res.data);
  }, [path]);
  return { one, failed, load };
}
