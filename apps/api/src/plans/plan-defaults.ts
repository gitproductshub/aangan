import { type FeatureKey, type FeatureRole, PLAN_FEATURES, PLAN_ROLES, PLAN_TIERS, type PlanTerms, type PlanTier } from '@aangan/validation';
import { FREE_LISTINGS } from '../listings/free-listings.service.js';
import { VIDEO_MINUTES } from '../listings/video-minutes.service.js';

/** One plan as Super Admin has it: what the member gets, and whether it can be bought. */
export type Plan = PlanTerms & { role: FeatureRole; tier: PlanTier; on: boolean };
export type RolePlans = Record<PlanTier, Plan>;

const NAMES = {
  free: { en: 'Free', hi: 'फ्री', gu: 'ફ્રી' },
  basic: { en: 'Basic', hi: 'बेसिक', gu: 'બેઝિક' },
  normal: { en: 'Normal', hi: 'नॉर्मल', gu: 'નોર્મલ' },
  premium: { en: 'Premium', hi: 'प्रीमियम', gu: 'પ્રીમિયમ' },
} as const;
const plan = (name: keyof typeof NAMES, price: number, limits: PlanTerms['limits'], days = 30): Omit<Plan, 'role' | 'tier' | 'features'> => ({ name: { ...NAMES[name] }, price, days, on: true, limits });

const START: Record<FeatureRole, Record<PlanTier, Omit<Plan, 'role' | 'tier' | 'features'>>> = {
  CUSTOMER: {
    BASIC: plan('free', 0, { properties: FREE_LISTINGS, photos: 15, videoMinutes: VIDEO_MINUTES }, 0),
    NORMAL: plan('normal', 499, { properties: 10, photos: 25, videoMinutes: 6 }),
    PREMIUM: plan('premium', 599, { properties: null, photos: 40, videoMinutes: 10 }),
  },
  BROKER: {
    BASIC: plan('basic', 499, { properties: 25, leads: 100, photos: 15, videoMinutes: 4 }),
    NORMAL: plan('normal', 599, { properties: 100, leads: 300, photos: 25, videoMinutes: 6 }),
    PREMIUM: plan('premium', 699, { properties: null, leads: null, photos: 40, videoMinutes: 10 }),
  },
  BUILDER: {
    BASIC: plan('basic', 499, { projects: 3, team: 5, leads: 100, photos: 15, videoMinutes: 4 }),
    NORMAL: plan('normal', 599, { projects: 10, team: 15, leads: 300, photos: 25, videoMinutes: 6 }),
    PREMIUM: plan('premium', 699, { projects: null, team: null, leads: null, photos: 40, videoMinutes: 10 }),
  },
  DEVELOPER: {
    BASIC: plan('basic', 499, { projects: 3, properties: 10, leads: 100, photos: 15, videoMinutes: 4 }),
    NORMAL: plan('normal', 599, { projects: 10, properties: 30, leads: 300, photos: 25, videoMinutes: 6 }),
    PREMIUM: plan('premium', 699, { projects: null, properties: null, leads: null, photos: 40, videoMinutes: 10 }),
  },
  VENDOR: {
    BASIC: plan('basic', 499, { leads: 50, photos: 30, videoMinutes: 4 }),
    NORMAL: plan('normal', 599, { leads: 200, photos: 40, videoMinutes: 6 }),
    PREMIUM: plan('premium', 699, { leads: null, photos: 50, videoMinutes: 10 }),
  },
};
/** What a smaller plan does not have, and why Premium is worth it; Premium has all. A customer keeps everything he had before the plans. */
const NOT_IN: Partial<Record<FeatureRole, Partial<Record<PlanTier, FeatureKey[]>>>> = {
  BROKER: { BASIC: ['deals', 'network', 'reports'], NORMAL: ['reports'] },
  BUILDER: { BASIC: ['brokers', 'vendors', 'reports'], NORMAL: ['reports'] },
  DEVELOPER: { BASIC: ['brokers', 'vendors', 'money', 'reports'], NORMAL: ['money', 'reports'] },
  VENDOR: { BASIC: ['oldWork'] },
};
const featuresIn = (role: FeatureRole, tier: PlanTier) => PLAN_FEATURES[role].filter((key) => !NOT_IN[role]?.[tier]?.includes(key));
/** How Aangan came (owner, 31/12/2026: "put any for now, I change them in the panel"); "Reset to default" goes back to these. null = no limit. */
export const PLAN_DEFAULTS = Object.fromEntries(
  PLAN_ROLES.map((role) => [role, Object.fromEntries(PLAN_TIERS.map((tier) => [tier, { role, tier, ...START[role][tier], features: featuresIn(role, tier) }]))]),
) as unknown as Readonly<Record<FeatureRole, RolePlans>>;
