import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/api';
import { REFRESH_EVENT } from '../../../lib/live';

/** So long after the last key the answers go to the server; after a failure, so long until the next try. */
const WAIT_MS = 700;
const AGAIN_MS = 5000;
type Saved = 'saved' | 'saving' | 'failed';

/**
 * Something that is being written step by step (a property, a project): every answer is saved by itself, one request after the other. `flush` saves at once and
 * says whether it worked. Leaving the page saves what is still open.
 */
export function useSaved<Full extends object, Waiting extends object>(/** Its address in the API: read there, saved at `/save`. */ base: string, /** What the server takes; an answer that is not right yet stays on the screen with its hint and is not sent. Always the same function. */ fit: (body: Waiting) => Waiting) {
  const [one, setOne] = useState<Full | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [saved, setSaved] = useState<Saved>('saved');
  const waiting = useRef<Waiting>({} as Waiting);
  const running = useRef<Promise<boolean>>(Promise.resolve(true));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    const res = await api<Full>(base);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setOne(res.data);
  }, [base]);
  useEffect(() => void load(), [load]);

  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    running.current = running.current.then(async () => {
      const body = fit(waiting.current);
      if (Object.keys(body).length === 0) return true;
      waiting.current = {} as Waiting;
      setSaved('saving');
      const res = await api(`${base}/save`, { method: 'POST', body });
      if (!res.ok) {
        waiting.current = { ...body, ...waiting.current };
        // No network or the server is busy: by itself once more. A refusal waits for the next change.
        if (res.status === 0 || res.status >= 500 || res.status === 429) timer.current = setTimeout(() => void flush(), AGAIN_MS);
      }
      setSaved(res.ok ? 'saved' : 'failed');
      return res.ok;
    });
    return running.current;
  }, [base, fit]);

  const change = useCallback(
    (next: Partial<Full>, answers: Waiting) => {
      setOne((l) => (l ? { ...l, ...answers, ...next } : l));
      waiting.current = { ...waiting.current, ...answers };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), WAIT_MS);
    },
    [flush],
  );

  useEffect(() => {
    const hidden = () => document.visibilityState === 'hidden' && void flush();
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      const open = Object.keys(fit(waiting.current)).length > 0;
      // The list that opens now may have asked before this was saved.
      void flush().then((ok) => {
        clearTimeout(timer.current);
        if (open && ok) window.dispatchEvent(new Event(REFRESH_EVENT));
      });
    };
  }, [flush, fit]);

  return { one, setOne, failed, load, saved, change, flush };
}
