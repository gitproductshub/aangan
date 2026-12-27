import type { LandFields, LandPaper, LandPaperState } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { Messages } from '../../../i18n/en';
import { dayDate } from '../../../lib/date';
import { FORM_ICON, sizeText } from '../_property/property-types';

/** Answers of GET /developer/lands (apps/api/src/developer). */
export interface LandLine extends LandFields {
  id: string;
  at: string;
}
export const LAND_ICON = FORM_ICON.LAND;
export type PaperState = LandPaperState | 'NONE';
export const PAPER_TONE: Record<PaperState, BadgeTone> = { NONE: 'off', APPLIED: 'warn', DONE: 'ok', REFUSED: 'bad' };
export const stateOf = (land: LandFields, paper: LandPaper): PaperState => land.papers[paper].state ?? 'NONE';

/** "32.5 Vigha" */
export const landSize = ({ size, unit }: LandFields, m: Messages): string | null => (size === null ? null : sizeText(size, unit, m.property));
/** "NA/JND/778/26 · 15/04/2026" */
export const paperText = (land: LandFields, paper: LandPaper): string => [land.papers[paper].no, land.papers[paper].on && dayDate(land.papers[paper].on)].filter(Boolean).join(' · ');

export const landWrong = (code: string | undefined, { wrong }: Messages['lands']): string => (code === 'LAND_GONE' ? wrong.GONE : code === 'LANDS_FULL' ? wrong.FULL : wrong.OTHER);
