import type { ListingPurpose } from '@aangan/validation';
import { useCallback, useState } from 'react';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import type { EnquiryLine } from '../_enquiry/enquiry-types';
import type { OpenLine } from '../_find/find-types';
import type { Names } from '../_property/property-types';

type Both<T> = Record<ListingPurpose, T>;
/** Answer of GET /customer/home (apps/api/src/customer/home.service.ts). */
export interface Board {
  city: Names | null;
  fresh: Both<number>;
  newest: Both<OpenLine[]>;
  saved: number;
  needs: { open: number; fits: number };
  mine: Both<{ live: number; waiting: number }>;
  waiting: { in: number; out: number };
  asked: number;
  visits: EnquiryLine[];
  latest: EnquiryLine[];
}

/** Coming back to Home shows the numbers of before at once (this tab, this login only). */
let kept: { memberId: string; board: Board } | null = null;

export function useBoard(memberId: string): Board | null {
  const [board, setBoard] = useState<Board | null>(() => (kept?.memberId === memberId ? kept.board : null));
  const load = useCallback(async () => {
    const res = await api<Board>('/customer/home');
    if (!res.ok) return;
    kept = { memberId, board: res.data };
    setBoard(res.data);
  }, [memberId]);
  useRefresh(load);
  return board;
}
