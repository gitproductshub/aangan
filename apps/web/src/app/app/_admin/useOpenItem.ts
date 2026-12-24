'use client';

import { useEffect, useRef } from 'react';
import { api } from '../../../lib/api';

/** The address names one item (a line of the dashboard's to-do list): asks for it once and opens it; gone meanwhile = only the list. */
export function useOpenItem<T>(path: string | null, onItem: (item: T) => void): void {
  const show = useRef(onItem);
  show.current = onItem;
  useEffect(() => {
    if (!path) return;
    let here = true;
    void api<{ items: T[] } | T>(path).then((res) => {
      if (!here || !res.ok) return;
      const item = res.data && typeof res.data === 'object' && 'items' in res.data ? res.data.items[0] : res.data;
      if (item) show.current(item);
    });
    return () => {
      here = false;
    };
  }, [path]);
}
