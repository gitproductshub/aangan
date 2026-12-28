import type { EnquiryState, FeeKind, UnitState } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { LookedProject, ProjectTileLine } from '../../../components/project/project-look';
import type { Messages } from '../../../i18n/en';
import { rupees } from '../../../lib/money';
import { feeText, type Terms } from '../_agreement/agreement-types';

/** The words of a builder's project, or of a developer's (Phase 7.10). */
export const salesWords = ({ sales }: Messages, developer: boolean): Messages['sales'] => (developer ? { ...sales, ...sales.developer, customers: { ...sales.customers, ...sales.developer.customers } } : sales);

/** Answers of apps/api/src/agreements/project-offers.service.ts and project-sales.service.ts (Phase 6.7). */
export interface NetworkProject {
  /** The offer: with it he says yes. */
  id: string;
  project: ProjectTileLine;
  /** The company. */
  from: string;
  terms: Terms;
  /** So many units it is about; null = all. */
  units: number | null;
  since: string;
  agreement: { id: string; active: boolean } | null;
}
export interface NetworkProjectPage extends NetworkProject {
  page: LookedProject;
}
/** All that a demo is told (V3-11). */
export interface ProjectsGlimpse {
  total: number;
  items: ProjectTileLine[];
}
/** On what terms a project stands there for every broker: part of GET /builder/projects/:id/brokers. */
export interface ProjectOffer {
  id: string;
  terms: Terms;
  /** The names of these units; null = the whole project. */
  units: string[] | null;
  since: string;
}
/** A customer whom this broker brings to a project. */
export interface SellerCustomer {
  id: string;
  customer: { id: string; name: string } | null;
  at: string;
  givenAt: string | null;
  now: { status: EnquiryState; visit: { at: string; state: 'ASKED' | 'AGREED' | 'OFF' } | null; units: { name: string; status: UnitState }[] } | null;
}
/** A unit that such a customer bought: only a record. */
export interface Deal {
  id: string;
  unit: string;
  price: number | null;
  feeKind: FeeKind;
  fee: number;
  /** null = a percent of a price that nobody wrote down. */
  amount: number | null;
  soldAt: string;
  undoneAt: string | null;
  paidAt: string | null;
  gotAt: string | null;
}
export interface CompanyDeal extends Deal {
  broker: string;
  project: { id: string; name: string | null };
  agreementId: string;
}
export interface CompanyBroker {
  /** His newest agreement. */
  id: string;
  name: string;
  active: boolean;
  projects: number;
  registered: number;
  given: number;
  deals: number;
  amount: number;
  open: number;
}
export interface CompanyBrokers {
  items: CompanyBroker[];
  total: number;
  sums: { brokers: number; given: number; deals: number; open: number };
}

export function dealState(d: Deal, t: Messages['sales']): { tone: BadgeTone; text: string } {
  if (d.undoneAt) return { tone: 'off', text: t.state.undone };
  if (!d.paidAt) return { tone: 'warn', text: t.state.open };
  return { tone: 'ok', text: d.gotAt ? t.state.settled : t.state.paid };
}
/** The commission in rupees, or that the price is missing for it. */
export const amountText = (d: Deal, t: Messages['sales']): string => (d.amount === null ? t.noAmount : rupees(d.amount));
/** What was agreed for each unit. */
export const dealFee = ({ feeKind, fee }: Deal, t: Messages['agreement']): string => feeText({ feeKind, fee, days: 0, exclusive: false, words: null }, 'PROJECT', t);
