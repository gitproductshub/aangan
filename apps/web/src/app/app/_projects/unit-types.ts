import type { UnitFields, UnitState } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { Messages } from '../../../i18n/en';
import { projectFail } from './project-types';

/** Answers of GET /builder/projects/:id/units and /units/counts (apps/api/src/projects/unit-view.ts). */
export interface UnitLine extends UnitFields {
  id: string;
  status: UnitState;
  bookedAt: string | null;
  soldAt: string | null;
  /** Whom it is booked or sold for, as far as this member may see it (Phase 6.5). */
  customer: { id: string; name: string | null } | null;
}
export interface UnitCounts {
  total: number;
  counts: Record<UnitState, number>;
}
export const UNIT_TONE: Record<UnitState, BadgeTone> = { AVAILABLE: 'ok', BOOKED: 'warn', SOLD: 'off' };
/** What can come next: booked, sold, or free again. */
export const NEXT: Record<UnitState, UnitState[]> = { AVAILABLE: ['BOOKED', 'SOLD'], BOOKED: ['SOLD', 'AVAILABLE'], SOLD: ['AVAILABLE'] };

export function unitFail(code: string | undefined, messages: Messages): string {
  const { wrong } = messages.projects.units;
  return code === 'UNIT_GONE' ? wrong.UNIT_CHANGED : code && code in wrong ? wrong[code as keyof typeof wrong] : projectFail(code, messages);
}
