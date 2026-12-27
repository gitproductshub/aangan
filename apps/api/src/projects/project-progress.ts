import { PROJECT_WORKS, type ProjectWork, type ProjectWorks, type WorkState } from '@aangan/validation';
import type { Db } from '../database/database.service.js';

/** How far a project is, as everybody sees it (P3 "Project progress update"; Phase 7.5). */
export interface ProgressView {
  percent: number;
  works: { work: ProjectWork; state: WorkState }[];
  /** "2026-12-27" */
  day: string;
  /** How it went: what was said before, the newest first. */
  before: { day: string; percent: number }[];
}
/** So many earlier days are shown. */
const BEFORE = 5;
const dayOf = (day: Date) => day.toISOString().slice(0, 10);

export async function progressOf(db: Db, projectId: string): Promise<ProgressView | null> {
  const [now, ...before] = await db.projectProgress.findMany({ where: { projectId }, orderBy: { day: 'desc' }, take: 1 + BEFORE, select: { day: true, percent: true, works: true } });
  if (!now) return null;
  const said = now.works as ProjectWorks;
  return { percent: now.percent, works: PROJECT_WORKS.flatMap((work) => (said[work] ? [{ work, state: said[work] }] : [])), day: dayOf(now.day), before: before.map(({ day, percent }) => ({ day: dayOf(day), percent })) };
}
