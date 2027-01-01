import { Injectable } from '@nestjs/common';
import { FILE_RULES, type FeatureKey, type FeatureRole, PLAN_NUMBERS, PLAN_ROLES, PLAN_TIERS, type PlanLimits, type PlanNumber, type PlanTerms, type PlanTier, PROJECT_FILES, SHOP_FILES } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { featuresOf } from '../auth/company-team.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { placesUsed } from '../listings/free-listings.service.js';
import { VideoMinutesService } from '../listings/video-minutes.service.js';
import { projectPlaces } from '../projects/project-places.js';
import { startOf } from '../payments/plan-days.js';
import { PlansService } from './plans.service.js';

export interface MyPlan {
  /** What he has bought; null = the free plan of a customer, a demo, or active without one. */
  plan: { tier: PlanTier; name: PlanTerms['name']; provisional: boolean; from: string; until: string } | null;
  /** Bought already, starts after the one of now. */
  next: { tier: PlanTier; name: PlanTerms['name']; from: string; until: string } | null;
  /** When none runs: the last one he had. */
  last: { name: PlanTerms['name']; until: string } | null;
  /** The name of the free plan, only for a customer without another one. */
  free: PlanTerms['name'] | null;
  numbers: {
    what: PlanNumber;
    /** null = no limit. */
    most: number | null;
    /** null = it is a number of each property, not of all together. */
    used: number | null;
  }[];
  /** What it has of the things a plan can have or not; null = all of it (a demo, active without a plan). */
  features: FeatureKey[] | null;
  /** Enquiries that wait for a higher plan or the next month. */
  waiting: number;
}
/** A plan that he can choose, and when it would begin: null = at once. */
export type PlanChoice = PlanTerms & { tier: PlanTier; starts: string | null };
type Who = Pick<AuthMember, 'userId' | 'role' | 'companyOwnerId'>;
/** Whose plan counts: in a team that of the owner of the company. */
const payerOf = (member: Who): string => member.companyOwnerId ?? member.userId;
const ORDER = ['PREMIUM', 'NORMAL', 'BASIC'];

/** Which plan a member has, and how much he may do with it. Every number is asked here, on the server, before something is added. */
@Injectable()
export class MyPlanService {
  constructor(
    private readonly database: DatabaseService,
    private readonly plans: PlansService,
    private readonly video: VideoMinutesService,
  ) {}

  /** The highest plan that runs now (the database does the same: plan_running()). */
  private async running(userId: string) {
    return (await this.plansOf(userId)).row;
  }
  private async plansOf(userId: string) {
    const now = new Date();
    const rows = await this.database.run({ kind: 'system', reason: 'plan of a member' }, (db) => db.subscription.findMany({ where: { userId, state: { not: 'OFF' }, endsAt: { gt: now } }, orderBy: { endsAt: 'desc' } }));
    const row = rows.filter((r) => r.startsAt <= now).sort((a, b) => ORDER.indexOf(a.tier) - ORDER.indexOf(b.tier))[0] ?? null;
    return { rows, row, next: rows.filter((r) => r.startsAt > now).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0] ?? null };
  }

  /** What he may have. Without a plan: a customer has the free one, everybody else (demo, active) no limit, as before the plans. */
  async limits(member: Who): Promise<PlanLimits & { videoMinutes: number }> {
    const row = await this.running(payerOf(member));
    const limits = row ? (row.terms as unknown as PlanTerms).limits : member.role === 'CUSTOMER' ? (await this.plans.one('CUSTOMER', 'BASIC')).limits : {};
    return { ...limits, videoMinutes: limits.videoMinutes ?? (await this.video.current()) };
  }

  async choices(member: Who): Promise<PlanChoice[]> {
    const role = PLAN_ROLES.find((r) => r === member.role);
    if (!role) return [];
    const [plans, { rows }] = await Promise.all([this.plans.of(role), this.plansOf(payerOf(member))]);
    const now = new Date();
    const starts = (tier: PlanTier) => {
      const at = startOf(tier, rows, now);
      return at > now ? at.toISOString() : null;
    };
    return PLAN_TIERS.map((tier) => plans[tier]).flatMap(({ on, tier, name, price, days, limits, features }) => (on ? [{ tier, name, price, days, limits, features, starts: starts(tier) }] : []));
  }

  /** Photos of one property, one project, or the shop. */
  async photos(member: Who, of: keyof typeof WITHOUT = 'property'): Promise<number> {
    return (await this.limits(member)).photos ?? WITHOUT[of];
  }

  async mine(member: Who): Promise<MyPlan> {
    const userId = payerOf(member);
    const role = PLAN_ROLES.find((r) => r === member.role);
    if (!role) return { plan: null, next: null, last: null, free: null, numbers: [], features: null, waiting: 0 };
    const { row, next } = await this.plansOf(userId);
    const limits: PlanLimits = await this.limits(member);
    return this.database.run({ kind: 'system', reason: 'how much of the plan is used' }, async (db) => ({
      next: next && { tier: next.tier as PlanTier, name: nameOf(next), from: next.startsAt.toISOString(), until: next.endsAt.toISOString() },
      last: row ? null : await lastOf(db, userId),
      plan: row && { tier: row.tier as PlanTier, name: nameOf(row), provisional: row.state === 'PROVISIONAL', from: row.startsAt.toISOString(), until: row.endsAt.toISOString() },
      free: !row && role === 'CUSTOMER' ? (await this.plans.one(role, 'BASIC')).name : null,
      numbers: row || role === 'CUSTOMER' ? await numbersOf(db, userId, role, limits) : [],
      features: row ? featuresOf(row.terms) : role === 'CUSTOMER' ? (await this.plans.one(role, 'BASIC')).features : null,
      waiting: await db.enquiry.count({ where: { toId: userId, waits: true } }),
    }));
  }
}

const nameOf = (row: { terms: unknown }) => (row.terms as PlanTerms).name;
async function lastOf(db: Db, userId: string): Promise<MyPlan['last']> {
  const row = await db.subscription.findFirst({ where: { userId, state: 'FIXED', endsAt: { lte: new Date() } }, orderBy: { endsAt: 'desc' }, select: { terms: true, endsAt: true } });
  return row && { name: nameOf(row), until: row.endsAt.toISOString() };
}

/** As many as before the plans, for who has none. */
const WITHOUT = { property: FILE_RULES.PHOTO.most, project: PROJECT_FILES.PHOTO.most, shop: SHOP_FILES.PHOTO.most };

async function numbersOf(db: Db, userId: string, role: FeatureRole, limits: PlanLimits): Promise<MyPlan['numbers']> {
  const numbers: MyPlan['numbers'] = [];
  for (const what of PLAN_NUMBERS[role]) numbers.push({ what, most: limits[what] ?? null, used: await usedOf(db, userId, what) });
  return numbers;
}
async function usedOf(db: Db, userId: string, what: PlanNumber): Promise<number | null> {
  if (what === 'properties') return placesUsed(db, userId);
  if (what === 'projects') return db.project.count({ where: { company: { ownerId: userId }, ...projectPlaces } });
  if (what === 'team') return db.companyMember.count({ where: { company: { ownerId: userId }, leftAt: null } });
  if (what === 'leads') return (await db.$queryRaw<{ n: number }[]>`SELECT leads_of_month(${userId}::uuid) AS n`)[0]?.n ?? 0;
  return null;
}
