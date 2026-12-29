import { useCallback, useState } from 'react';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';

/** So many answers of support he has not read. */
export function useTicketNumbers(on = true): number {
  const [unread, setUnread] = useState(0);
  const load = useCallback(async () => {
    if (!on) return;
    const res = await api<{ unread: number }>('/my-tickets/numbers');
    if (res.ok) setUnread(res.data.unread ?? 0);
  }, [on]);
  useRefresh(load);
  return unread;
}
