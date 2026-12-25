'use client';

import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';

/** What the server put into the page; where the API was asleep then, the browser asks once more. */
export function useAnswer<T>(initial: T | null, path: string): T | null {
  const [late, setLate] = useState<T | null>(null);
  const missing = initial === null;
  useEffect(() => {
    if (!missing) return;
    let here = true;
    void api<T>(path).then((res) => {
      if (here && res.ok) setLate(res.data);
    });
    return () => {
      here = false;
    };
  }, [missing, path]);
  return initial ?? late;
}
