import { FEATURE_PLANS, type FeatureKey, type FeatureLook, type FeaturePlan, type FeatureRole, FEATURES, SITE_FEATURES, type SiteFeatureKey } from '@aangan/validation';
import type { AccountStatus } from '../../../lib/panel-nav';

/** Answers of apps/api/src/features/features.controller.ts. */
export type FeatureState = 'ON' | FeatureLook;
export type AnyFeature = FeatureKey | SiteFeatureKey;
interface RuleMember {
  id: string;
  name: string;
  role: FeatureRole;
  status: AccountStatus;
}
export interface FeatureRule {
  id: string;
  feature: AnyFeature;
  /** The nearest counts: MEMBER, PLAN, ROLE, ALL. */
  scope: 'ALL' | 'ROLE' | 'PLAN' | 'MEMBER';
  role: FeatureRole | null;
  plan: FeaturePlan | null;
  member: RuleMember | null;
  state: FeatureState;
  /** Both null = lasting; else it counts only from the one day to the other, "2027-01-05". */
  from: string | null;
  until: string | null;
  running: boolean;
  reason: string;
  at: string;
  by: string | null;
}

/** The website, all five panels together, or one of them. */
export const PLACES = ['SITE', 'ALL', 'CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'] as const;
export type Place = (typeof PLACES)[number];
const KEYS = Object.keys(FEATURES) as FeatureKey[];
const isRole = (place: Place): place is FeatureRole => place !== 'SITE' && place !== 'ALL';

/** "All panels" has what more than one of them has; a whole panel is closed one by one. */
export function featuresOf(place: Place): AnyFeature[] {
  if (place === 'SITE') return Object.keys(SITE_FEATURES) as SiteFeatureKey[];
  if (place === 'ALL') return KEYS.filter((key) => key !== 'panel' && FEATURES[key].roles.length > 1);
  return KEYS.filter((key) => FEATURES[key].roles.includes(place));
}

/** For whom: everybody of this place, those on a demo or active, or one member. */
export type Who = { plan?: FeaturePlan; member?: RuleMember; /** His plan does not have it (GET /admin/features/plan/:id). */ locked?: FeatureKey[] };
export const hasDays = (rule: FeatureRule) => rule.from !== null || rule.until !== null;
/** The rule that says exactly this, the lasting one or the one with days; null = none of its own. */
export function ruleOf(rules: FeatureRule[], feature: AnyFeature, place: Place, { plan, member }: Who = {}, days = false): FeatureRule | null {
  return (
    rules.find((r) => r.feature === feature && hasDays(r) === days && (member ? r.member?.id === member.id : plan ? r.scope === 'PLAN' && r.role === place && r.plan === plan : isRole(place) ? r.scope === 'ROLE' && r.role === place : r.scope === 'ALL')) ?? null
  );
}
/** How it is for them now, with the rules of the wider circles; one with days that run goes first (features.service.ts counts the same way). `lasting`: without those with days. */
export function stateFor(rules: FeatureRule[], feature: AnyFeature, place: Place, who: Who = {}, lasting = false): FeatureState {
  const { member } = who;
  const role = member?.role ?? place;
  const plan = member ? FEATURE_PLANS.find((p) => p === member.status) : who.plan;
  const circles: [Place, Who][] = [...(member ? [[place, who] as [Place, Who]] : []), ...(plan ? [[role, { plan }] as [Place, Who]] : []), [role, {}], ['ALL', {}]];
  for (const [where, whom] of circles) {
    const timed = lasting ? null : ruleOf(rules, feature, where, whom, true);
    const rule = timed?.running ? timed : ruleOf(rules, feature, where, whom);
    if (rule && (rule.state !== 'ON' || rule.scope === 'MEMBER')) return rule.state;
    if (rule) break;
  }
  // On for the others, but only with a plan that has it.
  return (who.locked as AnyFeature[] | undefined)?.includes(feature) ? 'LOCK' : 'ON';
}
/** For whom it is another way than for the others of this place. */
export const exceptionsOf = (rules: FeatureRule[], feature: AnyFeature, place: Place) =>
  rules.filter((r) => r.feature === feature && (r.scope === 'MEMBER' ? place === 'ALL' || r.member?.role === place : place === 'ALL' ? r.scope !== 'ALL' : r.scope === 'PLAN' && r.role === place));
/** What can be chosen: a visitor has no plan to buy, a whole panel is never "hidden". */
export function waysOf(feature: AnyFeature, place: Place): FeatureState[] {
  if (place === 'SITE') return ['ON', 'SOON', 'HIDDEN'];
  return feature === 'panel' ? ['ON', 'SOON', 'LOCK'] : ['ON', 'SOON', 'LOCK', 'HIDDEN'];
}
