'use client';

import { useCallback, useState } from 'react';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';

/** So many agreements wait for an answer of this member; kept fresh by the live line. */
export function useAgreementNumbers(asks = true): number {
  const [waiting, setWaiting] = useState(0);
  const load = useCallback(async () => {
    if (!asks) return;
    const res = await api<{ waiting: number }>('/agreements/numbers');
    if (res.ok) setWaiting(res.data.waiting);
  }, [asks]);
  useRefresh(load);
  return waiting;
}
