import { LOCKER_PAPERS, type LockerPaper } from '@aangan/validation';
import type { Db } from '../database/database.service.js';

/** "7/12 is there": which papers these projects have. All that anybody else hears of them. */
export async function lockerPapers(db: Db, projectIds: string[]): Promise<Map<string, LockerPaper[]>> {
  const rows = projectIds.length ? await db.$queryRaw<{ project_id: string; paper: LockerPaper }[]>`SELECT * FROM locker_kinds(${projectIds}::uuid[])` : [];
  const of = new Map<string, LockerPaper[]>();
  for (const paper of LOCKER_PAPERS) for (const row of rows) if (row.paper === paper) of.set(row.project_id, [...(of.get(row.project_id) ?? []), paper]);
  return of;
}
