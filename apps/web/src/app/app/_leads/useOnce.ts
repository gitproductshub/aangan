import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import type { ProjectLine } from '../_projects/project-types';
import type { LeadPerson } from './lead-types';

function useOnce<T>(path: string | null): T | null {
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    if (path)
      void api<T>(path).then((res) => {
        if (res.ok) setData(res.data);
      });
  }, [path]);
  return data;
}
/** The team with its open customers; only for the owner and a manager. */
export const usePeople = (on: boolean): LeadPerson[] | null => useOnce<LeadPerson[]>(on ? '/builder/leads/people' : null);
/** The newest 50 projects of the company, to choose from. */
export const useProjectNames = (): ProjectLine[] | null => useOnce<{ items: ProjectLine[] }>('/builder/projects?limit=50')?.items ?? null;
