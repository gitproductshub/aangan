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
export type Who = { plan?: FeaturePlan; member?: RuleMember };
/** The rule that says exactly this; null = none of its own. */
export function ruleOf(rules: FeatureRule[], feature: AnyFeature, place: Place, { plan, member }: Who = {}): FeatureRule | null {
  return (
    rules.find((r) => r.feature === feature && (member ? r.member?.id === member.id : plan ? r.scope === 'PLAN' && r.role === place && r.plan === plan : isRole(place) ? r.scope === 'ROLE' && r.role === place : r.scope === 'ALL')) ?? null
  );
}
/** How it is for them now, with the rules of the wider circles; the server counts the same way (features.service.ts). */
export function stateFor(rules: FeatureRule[], feature: AnyFeature, place: Place, who: Who = {}): FeatureState {
  const { member } = who;
  const role = member?.role ?? place;
  const plan = member ? FEATURE_PLANS.find((p) => p === member.status) : who.plan;
  const near = [member ? ruleOf(rules, feature, place, who) : null, plan ? ruleOf(rules, feature, role, { plan }) : null, ruleOf(rules, feature, role), ruleOf(rules, feature, 'ALL')];
  return near.find((rule) => rule !== null)?.state ?? 'ON';
}
/** For whom it is another way than for the others of this place. */
export const exceptionsOf = (rules: FeatureRule[], feature: AnyFeature, place: Place) =>
  rules.filter((r) => r.feature === feature && (r.scope === 'MEMBER' ? place === 'ALL' || r.member?.role === place : place === 'ALL' ? r.scope !== 'ALL' : r.scope === 'PLAN' && r.role === place));
/** What can be chosen: a visitor and a customer have no plan to buy, a whole panel is never "hidden". */
export function waysOf(feature: AnyFeature, place: Place): FeatureState[] {
  if (place === 'SITE') return ['ON', 'SOON', 'HIDDEN'];
  return feature === 'panel' ? ['ON', 'SOON', 'LOCK'] : place === 'CUSTOMER' ? ['ON', 'SOON', 'HIDDEN'] : ['ON', 'SOON', 'LOCK', 'HIDDEN'];
}
