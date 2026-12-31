import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { FEATURES, type FeatureKey, type FeatureLook, type FeaturePlan, type FeatureRole, isFeature, PLAN_FEATURES, SITE_FEATURES, type SiteFeatureKey } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { planOf } from '../auth/company-team.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { timeId } from '../common/crypto.js';
import { indiaDay } from '../common/india-day.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { closest, type FeatureScope, FeaturesService, isRunning, isTimed } from './features.service.js';

export type FeatureState = 'ON' | FeatureLook;
export interface FeatureRule {
  id: string;
  feature: string;
  scope: FeatureScope;
  role: FeatureRole | null;
  plan: FeaturePlan | null;
  member: { id: string; name: string; role: AccountRole; status: AccountStatus } | null;
  state: FeatureState;
  /** Both null = lasting. `until` = the last day. */
  from: string | null;
  until: string | null;
  /** Its time is running now (always for a lasting one). */
  running: boolean;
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
  /** Days in India, "2027-01-05". */
  from?: string | undefined;
  until?: string | undefined;
  timed?: boolean | undefined;
}

/** So many single members on switches at most; for more there are role and plan. */
const MOST_RULES = 1000;
const refuse = (code: string, status = HttpStatus.BAD_REQUEST) => new HttpException({ statusCode: status, code }, status);
const as = (admin: AuthMember) => ({ kind: 'member' as const, userId: admin.userId, role: admin.role as AccountRole });

const DAY_MS = 86_400_000;
/** The first minute of a day in India. */
const startOf = (day: string): Date => {
  const at = new Date(`${day}T00:00:00+05:30`);
  if (Number.isNaN(at.getTime()) || indiaDay(at) !== day) throw refuse('FEATURE_TIME');
  return at;
};
const dayOf = { from: (at: Date | null) => at && indiaDay(at), until: (at: Date | null) => at && indiaDay(new Date(at.getTime() - 1)) };
const notOver = () => ({ OR: [{ untilAt: null }, { untilAt: { gt: new Date() } }] });
const isOver = (rule: { untilAt: Date | null }) => rule.untilAt !== null && rule.untilAt <= new Date();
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
        where: { endedAt: null, ...notOver() },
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
      from: dayOf.from(r.fromAt),
      until: dayOf.until(r.untilAt),
      running: isRunning(r),
      reason: r.reason,
      at: r.createdAt.toISOString(),
      by: r.by?.fullName ?? null,
    }));
  }

  /** What his plan does not have: locked for him, until a bigger plan or a switch for him alone. */
  async lockedByPlan(admin: AuthMember, id: string): Promise<FeatureKey[]> {
    const found = await this.database.run(as(admin), async (db) => {
      const user = await db.user.findUnique({ where: { id }, select: { role: true } });
      return user && { role: user.role, plan: await planOf(db, id) };
    });
    return found ? (PLAN_FEATURES[found.role as FeatureRole] ?? []).filter((key) => !this.features.planHas(key, found)) : [];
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
    const fromAt = change.from ? startOf(change.from) : null;
    const untilAt = change.until ? new Date(startOf(change.until).getTime() + DAY_MS) : null;
    const timed = fromAt !== null || untilAt !== null || change.timed === true;
    if ((fromAt && untilAt && untilAt <= fromAt) || (untilAt && untilAt <= new Date()) || (timed && to !== 'SAME' && !fromAt && !untilAt)) throw refuse('FEATURE_TIME');
    const who = { feature, scope, role: byRole ? change.role! : null, plan: scope === 'PLAN' ? change.plan! : null, userId: scope === 'MEMBER' ? (change.memberId ?? null) : null };

    await this.database.run(as(admin), async (db) => {
      const member = who.userId ? await db.user.findUnique({ where: { id: who.userId }, select: { role: true, status: true } }) : null;
      // Somebody of a builder's team works under the rules of the company: there its owner is chosen.
      const inTeam = who.userId !== null && (await db.companyMember.count({ where: { userId: who.userId, leftAt: null } })) > 0;
      if (scope === 'MEMBER' && (!member || member.status === 'CLOSED' || !roles.includes(member.role) || inTeam)) throw refuse('FEATURE_MEMBER');
      const all = await db.featureRule.findMany({ where: { feature, endedAt: null } });
      const own = all.filter((r) => r.scope === scope && r.role === who.role && r.plan === who.plan && r.userId === who.userId);
      const last = own.find((r) => isTimed(r) === timed);
      // One whose days are over says nothing any more; it only makes room.
      const old = last && !isOver(last) ? last : undefined;
      if (old && stateOf(old) === to && dayOf.from(old.fromAt) === (change.from ?? null) && dayOf.until(old.untilAt) === (change.until ?? null)) return;
      // Is it like that without a rule of its own? Then none is written: the list holds only what is different.
      const status = member?.status ?? who.plan;
      const role = member?.role ?? who.role;
      const below = (r: (typeof all)[number]) => r.scope === 'ALL' || (role !== null && r.role === role && (r.scope === 'ROLE' ? scope !== 'ROLE' : scope === 'MEMBER' && r.scope === 'PLAN' && r.plan === status));
      const wider = scope === 'ALL' ? [] : all.filter((r) => below(r) && !own.includes(r) && !isOver(r));
      // For one with a time also the lasting one of the same people is "below".
      const under = closest([...wider, ...(timed ? own : [])].filter((r) => !isTimed(r)));
      // One with a time always says something of its own; "On" also where somebody wider is off for a time.
      const needed = to === 'SAME' ? false : timed || to !== 'ON' || (under !== null && !under.isOn) || wider.some((r) => isTimed(r) && !r.isOn) || (who.userId !== null && !this.features.planHas(feature as FeatureKey, { role: member!.role, plan: await planOf(db, who.userId) }));
      if (!old && !needed) return;
      if (last) await this.end(db, admin, [last.id]);
      if (needed) {
        if (all.length > MOST_RULES) throw refuse('FEATURE_TOO_MANY', HttpStatus.CONFLICT);
        await db.featureRule.create({ data: { id: timeId(), ...who, isOn: to === 'ON', look: to === 'ON' ? null : to, fromAt, untilAt, reason, byId: admin.userId } });
      }
      await writeAudit(db, {
        actorUserId: admin.userId,
        actorRole: admin.role,
        action: 'feature.change',
        entityType: who.userId ? 'user' : 'feature',
        entityId: who.userId ?? feature,
        details: { feature, scope, ...(who.role && { role: who.role }), ...(who.plan && { plan: who.plan }), from: stateOf(old ?? under), to: to === 'SAME' ? stateOf(under) : to, ...(timed && { timed, start: change.from ?? null, end: change.until ?? null }), was: old ? { state: stateOf(old), from: dayOf.from(old.fromAt), until: dayOf.until(old.untilAt) } : null, reason },
      });
    });
    await this.tell();
  }

  /** The lasting rules that are not about one member, for the settings file. */
  async lasting(admin: AuthMember): Promise<FeatureChange[]> {
    return (await this.rules(admin)).flatMap(({ feature, scope, role, plan, member, state, from, until }) => (member || from || until ? [] : [{ feature, scope, ...(role && { role }), ...(plan && { plan }), to: state }]));
  }

  /** The switches as they were before one "all on again" (Phase 10.6 "Put it back"); what was changed since then stays. */
  async restore(admin: AuthMember, endedAt: Date, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(as(admin), async (db) => {
      const gone = await db.featureRule.findMany({ where: { endedAt, ...notOver(), NOT: { user: { status: 'CLOSED' } } } });
      if (gone.length === 0) return;
      const { count } = await db.featureRule.createMany({
        data: gone.map(({ feature, scope, role, plan, userId, isOn, look, fromAt, untilAt }) => ({ id: timeId(), feature, scope, role, plan, userId, isOn, look, fromAt, untilAt, reason, byId: admin.userId })),
        skipDuplicates: true,
      });
      if (count > 0) await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'feature.restore', entityType: 'feature', entityId: 'all', details: { rules: count, reason } });
    });
    await this.tell();
  }

  /** Everything on again for everybody, also for single members (the starting value). */
  async reset(admin: AuthMember, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(as(admin), async (db) => {
      const ids = (await db.featureRule.findMany({ where: { endedAt: null }, select: { id: true } })).map((r) => r.id);
      if (ids.length === 0) return;
      const at = new Date();
      await this.end(db, admin, ids, at);
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'feature.reset', entityType: 'feature', entityId: 'all', details: { rules: ids.length, ended: at.toISOString(), reason } });
    });
    await this.tell();
  }

  private async end(db: Db, admin: AuthMember, ids: string[], at = new Date()): Promise<void> {
    await db.featureRule.updateMany({ where: { id: { in: ids }, endedAt: null }, data: { endedAt: at, byId: admin.userId } });
  }

  /** Open screens ask who they are again, and get the new list. */
  private async tell(): Promise<void> {
    await this.features.refresh();
    this.live.tellAll('notices');
  }
}
