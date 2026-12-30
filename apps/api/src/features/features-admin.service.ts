import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { FEATURES, type FeatureKey, type FeatureLook, type FeaturePlan, type FeatureRole, isFeature, SITE_FEATURES, type SiteFeatureKey } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { timeId } from '../common/crypto.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { closest, type FeatureScope, FeaturesService } from './features.service.js';

export type FeatureState = 'ON' | FeatureLook;
export interface FeatureRule {
  id: string;
  feature: string;
  scope: FeatureScope;
  role: FeatureRole | null;
  plan: FeaturePlan | null;
  member: { id: string; name: string; role: AccountRole; status: AccountStatus } | null;
  state: FeatureState;
  reason: string;
  at: string;
  by: string | null;
}
export interface FeatureChange {
  feature: string;
  scope: FeatureScope;
  role?: FeatureRole | undefined;
  plan?: FeaturePlan | undefined;
  memberId?: string | undefined;
  /** SAME = no rule of its own any more: as for the wider circle. */
  to: FeatureState | 'SAME';
}

/** So many single members on switches at most; for more there are role and plan. */
const MOST_RULES = 1000;
const refuse = (code: string, status = HttpStatus.BAD_REQUEST) => new HttpException({ statusCode: status, code }, status);
const as = (admin: AuthMember) => ({ kind: 'member' as const, userId: admin.userId, role: admin.role as AccountRole });

const stateOf = (rule: { isOn: boolean; look: string | null } | null | undefined): FeatureState => (!rule || rule.isOn ? 'ON' : (rule.look as FeatureLook));

/** Super Admin > Aangan control > "Features" (P1 Master Control 1, 2, 3, 6; Phase 10.5). */
@Injectable()
export class FeaturesAdminService {
  constructor(
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly features: FeaturesService,
    private readonly live: LiveEvents,
  ) {}

  async rules(admin: AuthMember): Promise<FeatureRule[]> {
    const rows = await this.database.run(as(admin), (db) =>
      db.featureRule.findMany({
        where: { endedAt: null },
        orderBy: { id: 'desc' },
        take: MOST_RULES,
        include: { by: { select: { fullName: true } }, user: { select: { id: true, fullName: true, role: true, status: true } } },
      }),
    );
    return rows.map((r) => ({
      id: r.id,
      feature: r.feature,
      scope: r.scope as FeatureScope,
      role: r.role as FeatureRole | null,
      plan: r.plan as FeaturePlan | null,
      member: r.user && { id: r.user.id, name: r.user.fullName, role: r.user.role, status: r.user.status },
      state: stateOf(r),
      reason: r.reason,
      at: r.createdAt.toISOString(),
      by: r.by?.fullName ?? null,
    }));
  }

  async change(admin: AuthMember, change: FeatureChange, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const { feature, scope, to } = change;
    if (!isFeature(feature)) throw refuse('FEATURE_INVALID');
    const site = Object.hasOwn(SITE_FEATURES, feature) ? (feature as SiteFeatureKey) : null;
    // The website is the same for everybody, and a visitor has no plan to buy. A whole panel is closed one by one.
    if (site ? scope !== 'ALL' || to === 'LOCK' : feature === 'panel' && (scope === 'ALL' || to === 'HIDDEN')) throw refuse('FEATURE_INVALID');
    const roles: readonly string[] = site ? [] : FEATURES[feature as FeatureKey].roles;
    const byRole = scope === 'ROLE' || scope === 'PLAN';
    if (byRole && (!change.role || !roles.includes(change.role))) throw refuse('FEATURE_INVALID');
    if (scope === 'PLAN' && !change.plan) throw refuse('FEATURE_INVALID');
    const who = { feature, scope, role: byRole ? change.role! : null, plan: scope === 'PLAN' ? change.plan! : null, userId: scope === 'MEMBER' ? (change.memberId ?? null) : null };

    await this.database.run(as(admin), async (db) => {
      const member = who.userId ? await db.user.findUnique({ where: { id: who.userId }, select: { role: true, status: true } }) : null;
      // Somebody of a builder's team works under the rules of the company: there its owner is chosen.
      const inTeam = who.userId !== null && (await db.companyMember.count({ where: { userId: who.userId, leftAt: null } })) > 0;
      if (scope === 'MEMBER' && (!member || member.status === 'CLOSED' || !roles.includes(member.role) || inTeam)) throw refuse('FEATURE_MEMBER');
      const all = await db.featureRule.findMany({ where: { feature, endedAt: null } });
      const old = all.find((r) => r.scope === scope && r.role === who.role && r.plan === who.plan && r.userId === who.userId);
      if (old && stateOf(old) === to) return;
      // Is it like that without a rule of its own? Then none is written: the list holds only what is different.
      const status = member?.status ?? who.plan;
      const role = member?.role ?? who.role;
      const below = (r: (typeof all)[number]) => r.scope === 'ALL' || (role !== null && r.role === role && (r.scope === 'ROLE' ? scope !== 'ROLE' : scope === 'MEMBER' && r.scope === 'PLAN' && r.plan === status));
      const under = scope === 'ALL' ? null : closest(all.filter((r) => r.id !== old?.id && below(r)));
      const needed = to === 'ON' ? under !== null && !under.isOn : to !== 'SAME';
      if (!old && !needed) return;
      if (old) await this.end(db, admin, [old.id]);
      if (needed) {
        if (all.length > MOST_RULES) throw refuse('FEATURE_TOO_MANY', HttpStatus.CONFLICT);
        await db.featureRule.create({ data: { id: timeId(), ...who, isOn: to === 'ON', look: to === 'ON' ? null : to, reason, byId: admin.userId } });
      }
      await writeAudit(db, {
        actorUserId: admin.userId,
        actorRole: admin.role,
        action: 'feature.change',
        entityType: who.userId ? 'user' : 'feature',
        entityId: who.userId ?? feature,
        details: { feature, scope, ...(who.role && { role: who.role }), ...(who.plan && { plan: who.plan }), from: stateOf(old ?? under), to: to === 'SAME' ? stateOf(under) : to, reason },
      });
    });
    await this.tell();
  }

  /** Everything on again for everybody, also for single members (the starting value). */
  async reset(admin: AuthMember, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(as(admin), async (db) => {
      const ids = (await db.featureRule.findMany({ where: { endedAt: null }, select: { id: true } })).map((r) => r.id);
      if (ids.length === 0) return;
      await this.end(db, admin, ids);
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'feature.reset', entityType: 'feature', entityId: 'all', details: { rules: ids.length, reason } });
    });
    await this.tell();
  }

  private async end(db: Db, admin: AuthMember, ids: string[]): Promise<void> {
    await db.featureRule.updateMany({ where: { id: { in: ids }, endedAt: null }, data: { endedAt: new Date(), byId: admin.userId } });
  }

  /** Open screens ask who they are again, and get the new list. */
  private async tell(): Promise<void> {
    await this.features.refresh();
    this.live.tellAll('notices');
  }
}
