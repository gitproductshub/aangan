import type { LeadLine, VisitLine } from '../_leads/lead-types';

export interface Sold {
  n: number;
  value: number;
  /** So many of them have no price written down. */
  noPrice: number;
}
export interface UnitCount {
  free: number;
  booked: number;
  sold: number;
}
export type SoldMonth = { month: string } & Sold;
/** GET /builder/dashboard (apps/api/src/projects/company-reports.service.ts). */
export interface CompanyBoardData {
  customers: { waiting: number; notGiven: number };
  visitsToday: number;
  units: UnitCount;
  projects: ({ id: string; name: string | null } & UnitCount)[];
  liveProjects: number;
  /** null = Sales does not see it. */
  sold: SoldMonth[] | null;
  latest: LeadLine[];
  next: VisitLine[];
}
export interface Counts {
  sold: Sold;
  customers: number;
  visits: number;
}
export type MonthCounts = { month: string } & Counts;
/** GET /builder/reports: a financial year. */
export interface CompanyReportData {
  year: number;
  since: number;
  months: MonthCounts[];
  projects: ({ id: string; name: string | null } & Counts)[];
  people: ({ id: string | null; name: string | null; role: 'OWNER' | 'MANAGER' | 'SALES' | null } & Counts)[];
  from: Record<LeadLine['source'], number>;
}

export const allOf = (u: UnitCount): number => u.free + u.booked + u.sold;
export function totalSold(months: Sold[]): Sold {
  return months.reduce((a, m) => ({ n: a.n + m.n, value: a.value + m.value, noPrice: a.noPrice + m.noPrice }), { n: 0, value: 0, noPrice: 0 });
}
/** The height of a column: the money; when no unit has a price, how many. */
export const heightOf = (months: Sold[]): ((m: Sold) => number) => (months.some((m) => m.value > 0) ? (m) => m.value : (m) => m.n);
