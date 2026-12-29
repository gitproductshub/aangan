'use client';

import { useCallback, useState } from 'react';
import { api } from '../../../lib/api';
import type { MenuWord } from '../../../lib/panel-menu';
import { useRefresh } from '../_admin/useRefresh';
import { useMember } from '../member-context';

type StaffNumbers = Partial<Record<MenuWord, number>>;

/** How many wait behind each page of the staff panel; the server counts only what the rights open. Kept fresh by the live line. */
export function useStaffNumbers(): StaffNumbers {
  const on = useMember().role === 'STAFF';
  const [numbers, setNumbers] = useState<StaffNumbers>({});
  const load = useCallback(async () => {
    if (!on) return;
    const res = await api<StaffNumbers>('/staff/numbers');
    if (res.ok) setNumbers(res.data);
  }, [on]);
  useRefresh(load);
  return numbers;
}
