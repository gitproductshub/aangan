'use client';

import { useCallback, useState } from 'react';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import type { LeadNumbers } from './lead-types';

/** What waits in "Enquiries" of a builder's company; of Sales only his own. null while unknown, or not for this role. */
export function useLeadNumbers(on: boolean): LeadNumbers | null {
  const [numbers, setNumbers] = useState<LeadNumbers | null>(null);
  const load = useCallback(async () => {
    if (!on) return;
    const res = await api<LeadNumbers>('/builder/leads/numbers');
    if (res.ok) setNumbers(res.data);
  }, [on]);
  useRefresh(load);
  return on ? numbers : null;
}
