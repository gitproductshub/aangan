import { isDeepStrictEqual } from 'node:util';
import { BadRequestException, Injectable } from '@nestjs/common';
import { type FeatureRole, isFreePlan, PLAN_FEATURES, PLAN_NUMBERS, PLAN_ROLES, PLAN_TIERS, planProblems, type PlanTier } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { FeaturesService, planKey } from '../features/features.service.js';
import { LiveEvents } from '../live/live-events.js';
import { DatabaseService } from '../database/database.service.js';
import { FreeListingsService } from '../listings/free-listings.service.js';
import { VideoMinutesService } from '../listings/video-minutes.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';
import { type Plan, PLAN_DEFAULTS, type RolePlans } from './plan-defaults.js';

type Stored = Plan & Prisma.InputJsonObject;
export type AllPlans = Record<FeatureRole, RolePlans>;
export const PLAN_KEYS = PLAN_ROLES.flatMap((role) => PLAN_TIERS.map((tier) => ({ role, tier, key: planKey(role, tier) })));
const roles = <T>(of: (role: FeatureRole) => T) => Object.fromEntries(PLAN_ROLES.map((role) => [role, of(role)])) as Record<FeatureRole, T>;

/** Only the known fields, in one order; a field that a later version added has its starting value. null = not a plan. */
function readPlan(role: FeatureRole, tier: PlanTier, stored: unknown): Plan | null {
  const first = PLAN_DEFAULTS[role][tier];
  const given = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<Plan>;
  const { en, hi, gu } = { ...first.name, ...given.name };
  const plan: Plan = {
    role,
    tier,
    name: { en, hi, gu },
    price: given.price ?? first.price,
    days: given.days ?? first.days,
    // The free one is always there: nobody loses his place to sell by a wrong tap.
    on: isFreePlan(role, tier) || (given.on ?? first.on),
    limits: Object.fromEntries(PLAN_NUMBERS[role].map((name) => [name, given.limits?.[name] === undefined ? first.limits[name] : given.limits[name]])),
    features: given.features ?? first.features,
  };
  if (typeof stored !== 'object' || stored === null || typeof plan.on !== 'boolean' || planProblems(role, tier, plan).length > 0) return null;
  return { ...plan, features: PLAN_FEATURES[role].filter((key) => plan.features.includes(key)) };
}

/**
 * The three plans of every role (P1 Plan; Phase 11.1). Each is one setting of its own: change log, "Put it back" and the settings file work on it as
 * on every other. Two numbers of the free plan stand in "Listings" since Part 3: they stay there, and both screens show and change the same one.
 */
@Injectable()
export class PlansService {
  private readonly settings: Map<string, SuperAdminSetting<Stored>>;

  constructor(
    database: DatabaseService,
    private readonly free: FreeListingsService,
    private readonly video: VideoMinutesService,
    private readonly twoFactor: TwoFactorService,
    private readonly features: FeaturesService,
    private readonly live: LiveEvents,
  ) {
    this.settings = new Map(PLAN_KEYS.map(({ role, tier, key }) => [key, new SuperAdminSetting<Stored>(database, key, (stored) => readPlan(role, tier, stored) as Stored | null, 'plan.change')]));
  }

  async one(role: FeatureRole, tier: PlanTier): Promise<Plan> {
    const plan = (await this.settings.get(planKey(role, tier))!.read()) ?? PLAN_DEFAULTS[role][tier];
    if (!isFreePlan(role, tier)) return plan;
    return { ...plan, limits: { ...plan.limits, properties: await this.free.current(), videoMinutes: await this.video.current() } };
  }

  async of(role: FeatureRole): Promise<RolePlans> {
    return Object.fromEntries(await Promise.all(PLAN_TIERS.map(async (tier) => [tier, await this.one(role, tier)]))) as RolePlans;
  }

  async all(): Promise<{ plans: AllPlans; defaults: AllPlans }> {
    const plans = roles(() => ({}) as RolePlans);
    for (const role of PLAN_ROLES) plans[role] = await this.of(role);
    return { plans, defaults: PLAN_DEFAULTS };
  }

  /** It counts for who buys from now on; who has paid keeps what he bought until his days are over (`subscriptions.terms`). */
  async change(admin: AuthMember, role: FeatureRole, tier: PlanTier, wanted: Omit<Plan, 'role' | 'tier'>, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const next = readPlan(role, tier, wanted);
    if (!next) throw new BadRequestException({ code: 'PLAN_WRONG' });
    const now = await this.one(role, tier);
    const stored = { ...next };
    const before = { ...now };
    if (isFreePlan(role, tier)) {
      const { properties, videoMinutes } = next.limits;
      if (properties !== now.limits.properties) await this.free.change(by, properties!);
      if (videoMinutes !== now.limits.videoMinutes) await this.video.change(by, videoMinutes!);
      const { properties: p, videoMinutes: v } = PLAN_DEFAULTS[role][tier].limits;
      for (const one of [stored, before]) one.limits = { ...one.limits, properties: p, videoMinutes: v };
    }
    if (!isDeepStrictEqual(stored, before)) await this.settings.get(planKey(role, tier))!.change(by, stored as Stored, before as Stored);
    if (isFreePlan(role, tier) && !isDeepStrictEqual(stored.features, before.features)) {
      // The free plan counts at once, also on open screens.
      await this.features.refresh();
      this.live.tellAll('notices');
    }
  }
}
