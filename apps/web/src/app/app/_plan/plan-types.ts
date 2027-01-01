import type { FeatureKey, FeatureRole, PlanNumber, PlanTerms, PlanTier } from '@aangan/validation';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { dayDate, todayDay } from '../../../lib/date';
import { numberText, rupees } from '../../../lib/money';

/** One of the three plans of a role, as Super Admin has it (GET /admin/plans; apps/api/src/plans/plans.service.ts). */
export interface Plan extends PlanTerms {
  role: FeatureRole;
  tier: PlanTier;
  /** Members can choose it. */
  on: boolean;
}
export type RolePlans = Record<FeatureRole, Record<PlanTier, Plan>>;

type Words = Messages['plans'];
/** "Photos of the shop": the pictures of a plan are of what that role puts up. */
export const numberLabel = (t: Words, role: FeatureRole, what: PlanNumber): string =>
  what === 'photos' ? t.numbers.photos[role === 'VENDOR' ? 'shop' : role === 'BUILDER' || role === 'DEVELOPER' ? 'project' : 'property'] : t.numbers[what];
export const mostText = (t: Words, most: number | null | undefined): string => (most === null || most === undefined ? t.none : numberText(most));
export const priceOfPlan = (t: Words, { price }: Pick<PlanTerms, 'price'>): string => (price === 0 ? t.free : rupees(price));
export const daysOfPlan = (t: Words, { days }: Pick<PlanTerms, 'days'>): string => (days === 0 ? t.noEnd : days === 1 ? t.forDay : fill(t.forDays, { n: days }));

/** The 1st of the next month (India), when the customers of a month are counted anew: "01/02/2027". */
export function nextFirst(today = todayDay()): string {
  const [year = 0, month = 0] = today.split('-').map(Number);
  return dayDate(month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`);
}

/** Answer of GET /my-plan/choices: the plans of his role that can be chosen. */
export type PlanChoice = PlanTerms & { tier: PlanTier; /** After the plan he has; null = at once. */ starts: string | null };
/** Answer of GET /my-plan (apps/api/src/plans/my-plan.service.ts). */
export interface MyPlanView {
  plan: { tier: PlanTier; name: PlanTerms['name']; provisional: boolean; from: string; until: string } | null;
  /** Bought already, starts after the one of now. */
  next: { tier: PlanTier; name: PlanTerms['name']; from: string; until: string } | null;
  /** When none runs: the last one he had. */
  last: { name: PlanTerms['name']; until: string } | null;
  /** The name of the free plan, only for a customer without another one. */
  free: PlanTerms['name'] | null;
  numbers: { what: PlanNumber; most: number | null; /** null = a number of each property, not of all together. */ used: number | null }[];
  /** What it has of PLAN_FEATURES; null = all of it: a demo, active without a plan. */
  features: FeatureKey[] | null;
  /** Customers over the number of the plan. */
  waiting: number;
}
