'use client';

import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';

/**
 * What the server put into the page. Where the API was asleep then, or where only the browser can ask ("near me"), the browser asks. `failed`:
 * it got no answer either (`gone`: it is not there); `again` asks once more.
 */
export function useAnswer<T>(initial: T | null, path: string): { data: T | null; failed: boolean; gone: boolean; again: () => void } {
  const [late, setLate] = useState<{ path: string; data: T | null; gone: boolean } | null>(null);
  const [tries, setTries] = useState(0);
  const missing = initial === null;
  useEffect(() => {
    if (!missing) return;
    let here = true;
    void api<T>(path).then((res) => {
      if (here) setLate({ path, data: res.ok ? res.data : null, gone: !res.ok && res.status === 404 });
    });
    return () => {
      here = false;
    };
  }, [missing, path, tries]);
  const own = late?.path === path ? late : null;
  const again = () => {
    setLate(null);
    setTries((n) => n + 1);
  };
  return { data: initial ?? own?.data ?? null, failed: missing && own !== null && own.data === null, gone: own?.gone ?? false, again };
}
