import type { PartnerKind } from '@aangan/validation';
import type { CompanyBoardData, Counts } from '../_builder/board-types';
import type { PartnerLine } from '../_partner/partner-types';

/** Answers of GET /developer/dashboard and /developer/reports (apps/api/src/developer/developer-reports.service.ts). */
export interface DeveloperBoardData extends Omit<CompanyBoardData, 'projects' | 'sold'> {
  sold: NonNullable<CompanyBoardData['sold']>;
  /** `done` = percent of the work, as said last. */
  projects: (CompanyBoardData['projects'][number] & { done: number | null })[];
  /** Of all projects together; null = nothing written down yet. `plan` null = not every project has one. */
  money: { plan: number | null; out: number; in: number } | null;
  partners: PartnerLine[];
}
/** What was sold, who came, and the money: of a month, a project or the whole year. */
export type YearCounts = Counts & Record<PartnerKind | 'out' | 'in', number>;
export type YearMonth = { month: string } & YearCounts;
export interface DeveloperReportData {
  year: number;
  since: number;
  months: YearMonth[];
  projects: ({ id: string; name: string | null } & YearCounts)[];
}
