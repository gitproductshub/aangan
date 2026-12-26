'use client';

import { useCallback, useState } from 'react';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';

/** So many calls and visits of a broker are for today, or late. 0 while unknown, or not for this role. */
export function useBookNumber(on: boolean): number {
  const [today, setToday] = useState(0);
  const load = useCallback(async () => {
    if (!on) return;
    const res = await api<{ today: number }>('/broker/customers/number');
    if (res.ok) setToday(res.data.today);
  }, [on]);
  useRefresh(load);
  return on ? today : 0;
}
