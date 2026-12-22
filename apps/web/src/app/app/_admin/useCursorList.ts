'use client';

import { useCallback, useRef, useState } from 'react';
import { api } from '../../../lib/api';
import { type ListPage, PAGE_SIZE } from './member-types';
import { useRefresh } from './useRefresh';

/** One page of a cursor list: loads it, keeps it fresh, and goes Previous / Next. `path` has no cursor in it. */
export function useCursorList<T>(path: string, cursors: string[], setCursors: (next: string[]) => void) {
  const [data, setData] = useState<ListPage<T> | null>(null);
  const [failed, setFailed] = useState(false);
  const total = useRef<number | null>(null);
  const latest = useRef(0);
  const cursor = cursors[cursors.length - 1];

  const load = useCallback(async () => {
    const mine = ++latest.current;
    const url = cursor ? `${path}${path.includes('?') ? '&' : '?'}cursor=${cursor}` : path;
    const res = await api<ListPage<T>>(url);
    // A slower, older answer (typed on meanwhile) never replaces a newer one.
    if (mine !== latest.current) return;
    if (res.ok) {
      if (res.data.total !== null) total.current = res.data.total;
      setData(res.data);
    }
    setFailed(!res.ok);
  }, [path, cursor]);
  useRefresh(load);

  const page = cursors.length + 1;
  const pager = {
    page,
    total: total.current === null ? null : Math.max(1, Math.ceil(total.current / PAGE_SIZE)),
    hasNext: Boolean(data?.nextCursor),
    onPrev: () => setCursors(cursors.slice(0, -1)),
    onNext: () => data?.nextCursor && setCursors([...cursors, data.nextCursor]),
  };
  return { data, failed, count: total.current, load, pager };
}
