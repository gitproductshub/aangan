'use client';

import { useCallback, useState } from 'react';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import { usePageOff } from '../member-context';

export interface EnquiryNumbers {
  in: number;
  out: number;
  /** So often he asked to see the papers of a project (Phase 7.6). */
  papers?: number;
  /** So often he asked a developer to invest or to build together (Phase 7.7). */
  partners?: number;
  /** So many shops of vendors he asked (Phase 8.9). */
  shops?: number;
}

/** New enquiries and visits that wait for an answer; kept fresh by the live line. null while unknown, or not for this role. */
export function useEnquiryNumbers(wanted: boolean): EnquiryNumbers | null {
  const off = usePageOff('/app/enquiries');
  const on = wanted && !off;
  const [numbers, setNumbers] = useState<EnquiryNumbers | null>(null);
  const load = useCallback(async () => {
    if (!on) return;
    const res = await api<EnquiryNumbers>('/enquiries/numbers');
    if (res.ok) setNumbers(res.data);
  }, [on]);
  useRefresh(load);
  return on ? numbers : null;
}
