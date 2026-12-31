import type { EnquiryState, PartnerKind, UnitState } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { isAhead, STATE_TONE, VISIT_TONE, type Visit } from '../_enquiry/enquiry-types';

/** Answers of GET /builder/leads, /leads/:id, /leads/numbers, /leads/people and /builder/visits (apps/api/src/projects/leads.service.ts). */
export interface LeadLine {
  id: string;
  /** null = the account of who asked is closed, or it waits. */
  name: string | null;
  /** Over the number of customers of the plan (Phase 11.1). */
  waits: boolean;
  project: { id: string; name: string | null };
  /** Who looks after them; null = not given yet. */
  to: { id: string; name: string } | null;
  /** BROKER = given by a broker who sells the project (Phase 6.7). */
  source: 'ASKED' | 'OWN' | 'BROKER';
  /** That broker. */
  broker: string | null;
  status: EnquiryState;
  fresh: boolean;
  at: string;
  visit: Visit | null;
}
export interface LeadFull extends LeadLine {
  phone: string | null;
  note: string | null;
  units: { id: string; name: string; status: UnitState }[];
}
export interface LeadNumbers {
  waiting: number;
  notGiven: number;
  counts: Record<EnquiryState, number>;
  total: number;
  /** Of a developer: who else waits for him: investors, owners of land, who wants his land, a visit to answer, who wants the papers (Phase 7.7, 7.8). */
  others?: Record<PartnerKind | 'SALE' | 'ASKED' | 'PAPERS', number>;
}
export interface LeadPerson {
  id: string;
  name: string;
  role: 'OWNER' | 'MANAGER' | 'SALES';
  open: number;
}
export interface VisitLine extends Visit {
  id: string;
  lead: { id: string; name: string | null; waits: boolean };
  project: string | null;
  to: string | null;
}

/** How a customer stands, in one word: a visit ahead says more than "New". */
export function leadState(l: LeadLine, { enquiry: t }: Messages): { tone: BadgeTone; text: string } {
  if (l.waits) return { tone: 'off', text: t.waits.chip };
  if (isAhead(l.visit)) return { tone: VISIT_TONE[l.visit.state], text: t.visit.chip[l.visit.state] };
  return l.fresh ? { tone: 'warn', text: t.fresh } : { tone: STATE_TONE[l.status], text: t.states[l.status] };
}
export const openText = (n: number, t: Messages['lead']): string => (n === 0 ? t.openNone : fill(t.openMany, { n }));

export function leadFail(code: string | undefined, { lead: t, enquiry }: Messages): string {
  switch (code) {
    case 'LEAD_THERE':
      return t.there;
    case 'PROJECT_GONE':
      return t.projectGone;
    case 'LEAD_GONE':
    case 'VISIT_CHANGED':
    case 'UNIT_CHANGED':
    case 'UNIT_GONE':
    case 'TEAM_CHANGED':
      return enquiry.wrong.CHANGED;
    default:
      return enquiry.wrong.FAIL;
  }
}
