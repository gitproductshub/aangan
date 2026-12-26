import { useCallback, useState } from 'react';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import type { MyProjectsSummary } from './project-types';

/** How many projects there are, and whether the company has its name. */
export function useProjectSummary(): { summary: MyProjectsSummary | null; reload: () => Promise<void> } {
  const [summary, setSummary] = useState<MyProjectsSummary | null>(null);
  const reload = useCallback(async () => {
    const res = await api<MyProjectsSummary>('/builder/projects/summary');
    if (res.ok) setSummary(res.data);
  }, []);
  useRefresh(reload);
  return { summary, reload };
}
