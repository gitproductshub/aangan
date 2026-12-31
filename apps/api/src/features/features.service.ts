import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { FEATURES, type FeatureKey, type FeatureLook, type FeaturePlan, type FeatureRole, PLAN_FEATURES, type PlanTier, SITE_FEATURES, type SiteFeatureKey } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { LiveEvents } from '../live/live-events.js';

export type FeatureScope = 'ALL' | 'ROLE' | 'PLAN' | 'MEMBER';
export interface FeatureRuleLine {
  feature: string;
  scope: string;
  role: string | null;
  plan: string | null;
  userId: string | null;
  isOn: boolean;
  look: string | null;
  fromAt: Date | null;
  untilAt: Date | null;
}
type Who = Pick<AuthMember, 'userId' | 'role' | 'status' | 'companyOwnerId' | 'house' | 'plan'>;
/** The setting of one plan (plans.service.ts). */
export const planKey = (role: FeatureRole, tier: PlanTier) => `plans.${role}.${tier}`;
/** The account of Aangan has only what its own properties need (Phase 10.9), and is on no switch. */
const OF_THE_HOUSE: FeatureKey[] = ['panel', 'listings', 'enquiries', 'network'];

const SYSTEM: DbActor = { kind: 'system', reason: 'what is switched off' };
const EVERY_MS = 15_000;
/** The closest rule wins (P1): one member, then his plan, then his role, then everybody. */
const RANK: Record<string, number> = { MEMBER: 3, PLAN: 2, ROLE: 1, ALL: 0 };

type Timed = { fromAt?: Date | null; untilAt?: Date | null };
export const isTimed = (rule: Timed): boolean => !!rule.fromAt || !!rule.untilAt;
export const isRunning = (rule: Timed, now = new Date()): boolean => (!rule.fromAt || rule.fromAt <= now) && (!rule.untilAt || rule.untilAt > now);
/** The rule that counts among those that fit; for the same people one with a time goes before the lasting one. null = nobody said anything: it is on. */
export function closest<T extends { scope: string } & Timed>(rules: T[]): T | null {
  const rank = (rule: T) => RANK[rule.scope]! * 2 + (isTimed(rule) ? 1 : 0);
  return rules.filter((rule) => isRunning(rule)).reduce<T | null>((best, rule) => (best && rank(best) >= rank(rule) ? best : rule), null);
}
const planOf = (status: string): FeaturePlan | null => (status === 'DEMO' || status === 'ACTIVE' ? status : null);

/**
 * What Super Admin switched off (P1 Master Control; Phase 10.5). In memory, asked again every 15 seconds, so no request waits for the database. Counts only
 * for the five member panels and the website: Super Admin and staff are on no switch. It only takes away; rights and row-level security stay as they are.
 */
@Injectable()
export class FeaturesService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Features');
  private rules = new Map<string, FeatureRuleLine[]>();
  /** What the free plan of a customer has; null = everything a plan can have. */
  private free: FeatureKey[] | null = null;
  /** The rules with a time that ran at the last look; null = not looked yet. */
  private running: string | null = null;
  private timer: NodeJS.Timeout | undefined;
  private over = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  onApplicationBootstrap(): void {
    const again = async () => {
      await this.refresh().catch(() => this.logger.warn('the switches could not be read, the last ones stay'));
      if (this.over) return;
      this.timer = setTimeout(() => void again(), EVERY_MS);
      this.timer.unref();
    };
    void again();
  }

  onModuleDestroy(): void {
    this.over = true;
    clearTimeout(this.timer);
  }

  async refresh(): Promise<void> {
    const [found, free] = await this.database.run(SYSTEM, async (db) => [
      await db.featureRule.findMany({ where: { endedAt: null, OR: [{ untilAt: null }, { untilAt: { gt: new Date() } }] }, select: { id: true, feature: true, scope: true, role: true, plan: true, userId: true, isOn: true, look: true, fromAt: true, untilAt: true } }),
      await db.platformSetting.findUnique({ where: { key: planKey('CUSTOMER', 'BASIC') }, select: { value: true } }),
    ]);
    this.free = (free?.value as { features?: FeatureKey[] } | null | undefined)?.features ?? null;
    const next = new Map<string, FeatureRuleLine[]>();
    for (const rule of found) next.set(rule.feature, [...(next.get(rule.feature) ?? []), rule]);
    this.rules = next;
    // The time of a rule began or is over: the open screens ask who they are again.
    const running = found.filter((r) => isTimed(r) && isRunning(r)).map((r) => r.id).join();
    if (this.running !== null && this.running !== running) this.live.tellAll('notices');
    this.running = running;
  }

  /** Off for this member, and what he sees instead; null = on. */
  lookOf(key: FeatureKey, who: Who): FeatureLook | null {
    if (who.house) return OF_THE_HOUSE.includes(key) ? null : 'HIDDEN';
    const rules = this.rules.get(key) ?? [];
    if (!FEATURES[key].roles.includes(who.role as FeatureRole)) return null;
    // A team works under the rules of its company.
    const userId = who.companyOwnerId ?? who.userId;
    const plan = planOf(who.status);
    const rule = closest(rules.filter((r) => r.scope === 'ALL' || (r.scope === 'MEMBER' ? r.userId === userId : r.role === who.role && (r.scope === 'ROLE' || (plan !== null && r.plan === plan)))));
    if (rule && !rule.isOn) return rule.look as FeatureLook;
    // On for him alone goes before his plan; everything else that is on is only there when the plan has it.
    return rule?.scope === 'MEMBER' || this.planHas(key, who) ? null : 'LOCK';
  }

  /** Nothing is missing on a demo, for one who is active without a plan, and of what no plan can lack (PLAN_FEATURES). */
  planHas(key: FeatureKey, who: Pick<Who, 'role' | 'plan'>): boolean {
    if (!PLAN_FEATURES[who.role as FeatureRole]?.includes(key)) return true;
    const features = who.plan ? who.plan.features : who.role === 'CUSTOMER' ? this.free : null;
    return features === null || features.includes(key);
  }

  /** The whole panel, or the feature this route belongs to. */
  isOff(mark: string | undefined, who: Who): boolean {
    return this.lookOf('panel', who) !== null || (mark !== undefined && Object.hasOwn(FEATURES, mark) && this.lookOf(mark as FeatureKey, who) !== null);
  }

  /** Everything that is off for this member, for his screens. */
  offFor(who: Who): Partial<Record<FeatureKey, FeatureLook>> {
    return Object.fromEntries((Object.keys(FEATURES) as FeatureKey[]).flatMap((key) => {
      const look = this.lookOf(key, who);
      return look ? [[key, look]] : [];
    }));
  }

  siteLook(key: SiteFeatureKey): FeatureLook | null {
    const rule = closest(this.rules.get(key) ?? []);
    return rule && !rule.isOn ? (rule.look as FeatureLook) : null;
  }

  siteOff(): Partial<Record<SiteFeatureKey, FeatureLook>> {
    return Object.fromEntries((Object.keys(SITE_FEATURES) as SiteFeatureKey[]).flatMap((key) => {
      const look = this.siteLook(key);
      return look ? [[key, look]] : [];
    }));
  }
}
