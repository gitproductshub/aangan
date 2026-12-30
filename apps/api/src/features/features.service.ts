import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { FEATURES, type FeatureKey, type FeatureLook, type FeaturePlan, type FeatureRole, SITE_FEATURES, type SiteFeatureKey } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';

export type FeatureScope = 'ALL' | 'ROLE' | 'PLAN' | 'MEMBER';
export interface FeatureRuleLine {
  feature: string;
  scope: string;
  role: string | null;
  plan: string | null;
  userId: string | null;
  isOn: boolean;
  look: string | null;
}
type Who = Pick<AuthMember, 'userId' | 'role' | 'status' | 'companyOwnerId'>;

const SYSTEM: DbActor = { kind: 'system', reason: 'what is switched off' };
const EVERY_MS = 15_000;
/** The closest rule wins (P1): one member, then his plan, then his role, then everybody. */
const RANK: Record<string, number> = { MEMBER: 3, PLAN: 2, ROLE: 1, ALL: 0 };

/** The rule that counts among those that fit; null = nobody said anything: it is on. */
export function closest<T extends { scope: string }>(rules: T[]): T | null {
  return rules.reduce<T | null>((best, rule) => (best && RANK[best.scope]! >= RANK[rule.scope]! ? best : rule), null);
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
  private timer: NodeJS.Timeout | undefined;
  private over = false;

  constructor(private readonly database: DatabaseService) {}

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
    const found = await this.database.run(SYSTEM, (db) =>
      db.featureRule.findMany({ where: { endedAt: null }, select: { feature: true, scope: true, role: true, plan: true, userId: true, isOn: true, look: true } }),
    );
    const next = new Map<string, FeatureRuleLine[]>();
    for (const rule of found) next.set(rule.feature, [...(next.get(rule.feature) ?? []), rule]);
    this.rules = next;
  }

  /** Off for this member, and what he sees instead; null = on. */
  lookOf(key: FeatureKey, who: Who): FeatureLook | null {
    const rules = this.rules.get(key);
    if (!rules || !FEATURES[key].roles.includes(who.role as FeatureRole)) return null;
    // A team works under the rules of its company.
    const userId = who.companyOwnerId ?? who.userId;
    const plan = planOf(who.status);
    const rule = closest(rules.filter((r) => r.scope === 'ALL' || (r.scope === 'MEMBER' ? r.userId === userId : r.role === who.role && (r.scope === 'ROLE' || (plan !== null && r.plan === plan)))));
    return rule && !rule.isOn ? (rule.look as FeatureLook) : null;
  }

  /** The whole panel, or the feature this route belongs to. */
  isOff(mark: string | undefined, who: Who): boolean {
    return this.lookOf('panel', who) !== null || (mark !== undefined && Object.hasOwn(FEATURES, mark) && this.lookOf(mark as FeatureKey, who) !== null);
  }

  /** Everything that is off for this member, for his screens. */
  offFor(who: Who): Partial<Record<FeatureKey, FeatureLook>> {
    if (this.rules.size === 0) return {};
    return Object.fromEntries((Object.keys(FEATURES) as FeatureKey[]).flatMap((key) => {
      const look = this.lookOf(key, who);
      return look ? [[key, look]] : [];
    }));
  }

  siteLook(key: SiteFeatureKey): FeatureLook | null {
    const rule = this.rules.get(key)?.find((r) => r.scope === 'ALL');
    return rule && !rule.isOn ? (rule.look as FeatureLook) : null;
  }

  siteOff(): Partial<Record<SiteFeatureKey, FeatureLook>> {
    return Object.fromEntries((Object.keys(SITE_FEATURES) as SiteFeatureKey[]).flatMap((key) => {
      const look = this.siteLook(key);
      return look ? [[key, look]] : [];
    }));
  }
}
