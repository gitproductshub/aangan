import type { ProjectFull, ProjectLine, ProjectStatus } from '../_projects/project-types';

/** Answers of GET /admin/projects, /numbers and /:id (apps/api/src/projects/admin-projects.service.ts). */
interface ProjectOwner {
  id: string;
  fullName: string;
  email: string;
  city: string | null;
  role: 'BUILDER' | 'DEVELOPER';
  company: string | null;
}
export interface AdminProjectLine extends ProjectLine {
  owner: ProjectOwner;
}
export interface AdminProjectFull extends ProjectFull {
  owner: ProjectOwner & { phone: string | null; rera: string | null };
  /** Of a test account. */
  test: boolean;
}
export interface ProjectNumbers {
  counts: Record<ProjectStatus, number>;
  total: number;
}
/** What Super Admin sees; a draft is the builder's own. */
export const SENT_PROJECTS = ['WAITING', 'LIVE', 'REJECTED'] as const satisfies ProjectStatus[];
