'use client';

import { LISTING_FIELDS, type ListingField, type ListingFields, listingAnswerOk, type ListingPurpose, type ListingStep } from '@aangan/validation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/api';
import { REFRESH_EVENT } from '../../../lib/live';
import type { ListingFile, ListingFull } from './property-types';

/** So long after the last key the answers go to the server; after a failure, so long until the next try. */
const WAIT_MS = 700;
const AGAIN_MS = 5000;
type Saved = 'saved' | 'saving' | 'failed';
type Waiting = Partial<ListingFields> & { step?: ListingStep; purpose?: ListingPurpose };

/** What the server takes; an answer that is not right yet stays on the screen with its hint and is not sent. */
const fit = (body: Waiting): Waiting => Object.fromEntries(Object.entries(body).filter(([key, value]) => !LISTING_FIELDS.includes(key as ListingField) || listingAnswerOk(key as ListingField, value)));

/**
 * A property that is being written: every answer is saved by itself, one request after the other. `flush` saves at once and
 * says whether it worked. Leaving the page saves what is still open.
 */
export function useDraft(id: string) {
  const [listing, setListing] = useState<ListingFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [saved, setSaved] = useState<Saved>('saved');
  const waiting = useRef<Waiting>({});
  const running = useRef<Promise<boolean>>(Promise.resolve(true));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    const res = await api<ListingFull>(`/my-listings/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setListing(res.data);
  }, [id]);
  useEffect(() => void load(), [load]);

  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    running.current = running.current.then(async () => {
      const body = fit(waiting.current);
      if (Object.keys(body).length === 0) return true;
      waiting.current = {};
      setSaved('saving');
      const res = await api(`/my-listings/${id}/save`, { method: 'POST', body });
      if (!res.ok) {
        waiting.current = { ...body, ...waiting.current };
        // No network or the server is busy: by itself once more. A refusal waits for the next change.
        if (res.status === 0 || res.status >= 500 || res.status === 429) timer.current = setTimeout(() => void flush(), AGAIN_MS);
      }
      setSaved(res.ok ? 'saved' : 'failed');
      return res.ok;
    });
    return running.current;
  }, [id]);

  const change = useCallback(
    (next: Partial<ListingFull>, answers: Waiting) => {
      setListing((l) => (l ? { ...l, ...answers, ...next } : l));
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
  }, [flush]);

  /** Files are saved by their own requests; only what is shown changes here. */
  const setFiles = useCallback((next: (files: ListingFile[]) => ListingFile[]) => setListing((l) => (l ? { ...l, files: next(l.files) } : l)), []);

  return { listing, failed, load, saved, change, flush, setFiles };
}
