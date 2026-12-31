import type { Progress } from '../../../components/project/ProgressPart';
import type { Plot } from '../../../components/project/plots';
import type { PaymentStep, ProjectFields, ProjectStep } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { ProjectFile, ProjectTileLine, UnitSummary } from '../../../components/project/project-look';
import type { Messages } from '../../../i18n/en';

export const PROJECT_STATES = ['DRAFT', 'WAITING', 'LIVE', 'REJECTED'] as const;
export type ProjectStatus = (typeof PROJECT_STATES)[number];
export const PROJECT_TONE: Record<ProjectStatus, BadgeTone> = { DRAFT: 'off', WAITING: 'warn', LIVE: 'ok', REJECTED: 'bad' };

/** Answers of GET /builder/projects, /summary and /:id (apps/api/src/projects/project-view.ts). */
export interface ProjectLine extends ProjectTileLine {
  status: ProjectStatus;
  /** Everything needed is answered. */
  complete: boolean;
  sentAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
}
export interface ProjectFull extends ProjectLine, Omit<ProjectFields, 'name' | 'type' | 'kinds' | 'stage' | 'readyBy'> {
  step: ProjectStep;
  rejectReason: string | null;
  files: ProjectFile[];
  units: UnitSummary;
  plots: Plot[];
  progress: Progress | null;
  plan: PaymentStep[];
}
export interface MyProjectsSummary {
  counts: Record<ProjectStatus, number>;
  /** The company has its name and year: without them nothing of it is shown to anybody. */
  company: boolean;
  videoMinutes: number;
  photos: number;
}

export function projectFail(code: string | undefined, { projects: t, property, customer }: Messages): string {
  switch (code) {
    case 'PROJECT_GONE':
    case 'PROJECT_SENT':
    case 'PROJECT_CHANGED':
      return property.changedMeanwhile;
    case 'PROJECT_NOT_COMPLETE':
      return property.notComplete;
    case 'PROJECT_PLACES_FULL':
      return t.placesFull;
    case 'COMPANY_FIRST':
      return t.companyFirst;
    case 'LISTING_DRAFTS_FULL':
      return t.draftsFull;
    case 'LISTING_DAY_FULL':
      return t.dayFull;
    case 'LIST_ENTRY_GONE':
      return property.entryGone;
    default:
      return customer.saveFail;
  }
}
