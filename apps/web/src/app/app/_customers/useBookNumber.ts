'use client';

import { useCallback, useState } from 'react';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import { usePageOff } from '../member-context';

interface BookNumber {
  /** Calls and visits. */
  today: number;
  /** Reminders of the private diary (Phase 5.5). */
  notes: number;
}
const NONE: BookNumber = { today: 0, notes: 0 };

/** So much of a broker is for today, or late. 0 while unknown, or not for this role. */
export function useBookNumber(wanted: boolean): BookNumber {
  const off = usePageOff('/app/customers');
  const on = wanted && !off;
  const [number, setNumber] = useState(NONE);
  const load = useCallback(async () => {
    if (!on) return;
    const res = await api<BookNumber>('/broker/customers/number');
    if (res.ok) setNumber(res.data);
  }, [on]);
  useRefresh(load);
  return on ? number : NONE;
}
