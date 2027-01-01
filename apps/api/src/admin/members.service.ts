import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { CustomerKind, PlanTerms } from '@aangan/validation';
import { type AuditAction, type AuditEntry, writeAudit } from '../audit/audit.js';
import { accountView } from '../auth/account-state.js';
import { HoldsService, openAgain } from '../auth/holds.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { DemoSettingService } from '../auth/demo-setting.service.js';
import { oldEmailsOf } from '../auth/retired-email.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { decryptText, keyedHash } from '../common/crypto.js';
import { lateWhere, type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { type AccountStatus, Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { memberSearch } from '../search/member-search.js';

/** The 5 member roles. Super Admin and staff accounts are never listed or changed here (staff list: Part 2 line 19). */
export const MEMBER_ROLES = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
/** Everybody but Aangan itself and those deleted for good (Phase 10.7): of them only their number is left. */
export const A_MEMBER = { role: { in: [...MEMBER_ROLES] }, isHouse: false, forgottenAt: null } satisfies Prisma.UserWhereInput;
const MEMBER_STATES = ['PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED', 'SUSPENDED', 'BLOCKED', 'CLOSED'] as const;
export type MemberState = (typeof MEMBER_STATES)[number];
/** HELD = suspended or blocked together (the fourth card of Members). */
export const STATE_FILTERS = [...MEMBER_STATES, 'HELD'] as const;
export type StateFilter = (typeof STATE_FILTERS)[number];
/** The two groups of the queue: something needs a closer look (V5-21, V5-23), or nothing does. */
export const QUEUE_CHECKS = ['flagged', 'ready'] as const;
export type QueueCheck = (typeof QUEUE_CHECKS)[number];

export interface MemberView {
  id: string;
  fullName: string;
  role: MemberRole;
  /** A demo whose end has passed is DEMO_EXPIRED (same rule as the member's own screens). */
  status: MemberState;
  city: string | null;
  createdAt: string;
  demoDaysLeft: number | null;
  /** Suspended for some days: when it opens by itself. null = until Super Admin opens it, or not suspended. */
  suspendedUntil: string | null;
  emailVerified: boolean;
  /** Phone OTP comes later (Master Control); until then always false. */
  phoneVerified: boolean;
  /** Why this account needs a look (V5-21, V5-23): PHONE_USED_DEMO, EMAIL_USED_DEMO, DEVICE_USED_DEMO, RERA_USED_DEMO, LOCKED_BY_MEMBER. */
  flags: string[];
  /** Refused in the approval queue (still PENDING, can be approved later). */
  rejected: boolean;
}
interface ApprovalView extends MemberView {
  /** Demo days of this role now, or null when the role has no demo. */
  demoDays: number | null;
}
/** A row of the queue: with the short email, like the Members list. */
export interface QueueView extends ApprovalView {
  email: string;
}
export interface MemberHistory {
  action: string;
  at: string;
  reason: string | null;
}
/** A device the member is logged in on now. */
export interface MemberDevice {
  id: string;
  kind: 'PHONE' | 'COMPUTER';
  label: string;
  lastSeenAt: string;
}
/** An email the member changed away from; it stays reserved for this account until Super Admin frees it. */
export interface OldEmail {
  changeId: string;
  email: string;
  changedAt: string;
}
/** Who closed an account: the member himself, Aangan as a duplicate, or Aangan. */
export type ClosedBy = 'MEMBER' | 'DOUBLE' | 'AANGAN';
export interface ClosedView {
  at: string;
  until: string;
  by: ClosedBy;
  gone: string | null;
}
export interface MemberDetail extends ApprovalView {
  email: string;
  phone: string | null;
  /** RERA badge (builder, developer): the number that has it, and the one that waits for a check. */
  rera: { verified: string | null; waiting: string | null };
  /** Somebody of a builder's team (Phase 6.4): whose, and as what; null = in none. */
  team: { ownerId: string; company: string | null; role: string } | null;
  /** Only a customer: what they came for (P1 "Customer ke prakaar"). */
  kinds: string[];
  demoTotalDays: number | null;
  demoEndsAt: string | null;
  twoFactorOn: boolean;
  devicesLoggedIn: number;
  devices: MemberDevice[];
  lastSeenAt: string | null;
  oldEmails: OldEmail[];
  /** Closed as a duplicate: the account that stayed. */
  mergedInto: { id: string; fullName: string } | null;
  /** A closed account: until when it can be opened again, and who closed it; `gone` = deleted for good. */
  closed: ClosedView | null;
  /** What Super Admin (or the member's own lock link) did to this account, newest first. */
  history: MemberHistory[];
}
/** A row of the Members list: the full email, also of a closed account: nothing is hidden from Super Admin (owner rule 24/12/2026). */
export interface MemberListView extends MemberView {
  email: string;
}
export type MembersPage = ListPage<MemberListView>;
export type ApprovalsPage = ListPage<QueueView>;
/** Numbers on the role chips of the queue. */
export interface ApprovalsSummary {
  total: number;
  roles: Record<MemberRole, number>;
}
export interface ApprovedTogether {
  approved: number;
  /** Not approved: decided meanwhile, or a warning came up. */
  skipped: number;
}

/** The four cards, the orange strip and the numbers on the role tabs (V5-33). */
export interface MembersSummary {
  total: number;
  /** Joined in the last 7 days, today included (`weekStart`). */
  newThisWeek: number;
  /** In the approval queue (not the refused ones). */
  waiting: number;
  flagged: number;
  oldestWaitingAt: string | null;
  active: number;
  /** Suspended + blocked. */
  held: number;
  roles: Record<MemberRole, number>;
}

const HISTORY = 20;
export const DAY_MS = 24 * 60 * 60_000;
const INDIA_MS = 5.5 * 60 * 60_000;
/** "This week" = today and the 6 days before it, in India time: the same days as the chart on the dashboard. */
export const weekStart = (now: Date) => new Date(Math.floor((now.getTime() + INDIA_MS) / DAY_MS) * DAY_MS - INDIA_MS - 6 * DAY_MS);
const HISTORY_ACTIONS: AuditAction[] = [
  'member.add',
  'member.edit',
  'member.close',
  'member.open_closed',
  'member.forget',
  'account.delete',
  'member.look',
  'member.approve',
  'member.reject',
  'member.suspend',
  'member.block',
  'member.restore',
  'member.hold_over',
  'security.account_locked',
  'member.logout',
  'member.google_off',
  'member.free_days',
  'member.code_sent',
  'member.two_factor_reset',
  'member.email_back',
  'member.email_free',
  'member.merge',
  'member.merged',
  'member.demo_give',
  'member.demo_add',
  'member.demo_less',
  'member.demo_end',
  'member.activate',
  'member.phone_change',
  'member.phone_refuse',
  'member.rera_give',
  'member.rera_refuse',
  'member.rera_remove',
  'member.shop_give',
  'member.shop_refuse',
  'member.shop_remove',
];

export const ROW = {
  id: true,
  fullName: true,
  role: true,
  status: true,
  city: true,
  createdAt: true,
  demoEndsAt: true,
  demoStartedAt: true,
  demoDaysOwn: true,
  suspendedUntil: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
  reviewFlags: true,
  rejectedAt: true,
  email: true,
} satisfies Prisma.UserSelect;
type Row = Prisma.UserGetPayload<{ select: typeof ROW }>;

export const actorOf = (m: AuthMember): DbActor => (m.helper ? withTests(m.helper.by) : { kind: 'member', userId: m.userId, role: m.role });
/** Super Admin with the rows of the test accounts too ("Switch panel"). Only where he asks for one by its id, or for the test ones. Staff never: test staff see the test ones, real staff the real ones. */
export const withTests = (m: AuthMember): DbActor => ({ kind: 'member', userId: m.userId, role: m.role, tests: m.role === 'SUPER_ADMIN' });
type MemberErrorCode =
  | 'MEMBER_NOT_FOUND'
  /** Taking away so many days would end the demo now. */
  | 'DEMO_TOO_SHORT'
  /** A demo is at most 365 days from now. */
  | 'DEMO_TOO_LONG'
  /** The preview of "Apply to all" is old: the members changed meanwhile. */
  | 'DEMO_COUNT_CHANGED'
  | 'INVITE_ENDED'
  /** A new Super Admin needs an email no account uses or keeps. */
  | 'TEAM_EMAIL_USED'
  | 'TEAM_NOT_YOURSELF'
  /** Another staff role has this name. */
  | 'STAFF_ROLE_NAME_USED'
  /** Lists: this name is in the list already (also when it is hidden); or the entry / its city is not there. */
  | 'LIST_NAME_USED'
  | 'LIST_ENTRY_GONE'
  | 'MEMBER_STATE_CHANGED'
  /** Phase 10.7: this person had a free demo; nothing was changed; the 30 days are over; or they still run. */
  | 'DEMO_USED'
  | 'NOTHING_CHANGED'
  | 'BACK_OVER'
  | 'BACK_RUNS'
  | 'ROLE_HAS_NO_DEMO'
  /** The same account twice, or two different roles. */
  | 'MERGE_NOT_POSSIBLE'
  /** The account that would be closed is the open one: keep that one. */
  | 'MERGE_OTHER_ACTIVE';
export const refuse = (code: MemberErrorCode, status: HttpStatus) =>
  new HttpException({ statusCode: status, code }, status);

/** What a suspension / block writes on the account, and its days for the audit log. `days` left out = no end. */
export function holdData(to: 'SUSPENDED' | 'BLOCKED', days?: number): { status: AccountStatus; suspendedUntil: Date | null } {
  return { status: to, suspendedUntil: to === 'SUSPENDED' && days ? new Date(Date.now() + days * DAY_MS) : null };
}

/** A closed account, and a property Super Admin deleted, can come back for so long (PDF, Master Control). The database holds the same number. */
export const BACK_DAYS = 30;
/** Closed or deleted before this moment: too late to come back. */
export const backSince = (now = Date.now()): Date => new Date(now - BACK_DAYS * DAY_MS);
export const CLOSED = { closedAt: true, forgottenAt: true, mergedIntoId: true, requests: { where: { kind: 'ACCOUNT_DELETE' }, orderBy: { id: 'desc' }, take: 1, select: { createdAt: true } } } as const satisfies Prisma.UserSelect;
/** His own request stands beside the closing: both are written in the same moment. */
export function closedView(row: Prisma.UserGetPayload<{ select: typeof CLOSED }>): ClosedView | null {
  if (!row.closedAt) return null;
  const [asked] = row.requests;
  const himself = asked && Math.abs(asked.createdAt.getTime() - row.closedAt.getTime()) < 60_000;
  return { at: row.closedAt.toISOString(), until: new Date(row.closedAt.getTime() + BACK_DAYS * DAY_MS).toISOString(), by: row.mergedIntoId ? 'DOUBLE' : himself ? 'MEMBER' : 'AANGAN', gone: row.forgottenAt?.toISOString() ?? null };
}

export function memberEntry(admin: AuthMember, action: AuditAction, id: string, details: Prisma.InputJsonObject): AuditEntry {
  return { actorUserId: admin.userId, actorRole: admin.role, action, entityType: 'user', entityId: id, details };
}

export function view(row: Row, now: Date): MemberView {
  const state = accountView(row.status, row.demoEndsAt, row.demoStartedAt ?? row.createdAt, now);
  return {
    id: row.id,
    fullName: row.fullName,
    role: row.role as MemberRole,
    status: state.status,
    city: row.city,
    createdAt: row.createdAt.toISOString(),
    demoDaysLeft: state.demo?.daysLeft ?? null,
    suspendedUntil: row.suspendedUntil?.toISOString() ?? null,
    emailVerified: row.emailVerifiedAt !== null,
    phoneVerified: row.phoneVerifiedAt !== null,
    flags: row.reviewFlags,
    rejected: row.status === 'PENDING' && row.rejectedAt !== null,
  };
}

/** State filter in the database, with the same "a passed demo is expired" rule as accountView. */
export function stateWhere(state: StateFilter, now: Date): Prisma.UserWhereInput {
  if (state === 'HELD') return { status: { in: ['SUSPENDED', 'BLOCKED'] } };
  if (state === 'DEMO') return { status: 'DEMO', OR: [{ demoEndsAt: null }, { demoEndsAt: { gt: now } }] };
  if (state === 'DEMO_EXPIRED') return { OR: [{ status: 'DEMO_EXPIRED' }, { status: 'DEMO', demoEndsAt: { lte: now } }] };
  return { status: state };
}

export const QUEUE: Prisma.UserWhereInput = { role: { in: [...MEMBER_ROLES] }, status: 'PENDING', rejectedAt: null };
const checkWhere = (check: QueueCheck): Prisma.UserWhereInput => ({ reviewFlags: { isEmpty: check === 'ready' } });

/**
 * Super Admin > Members + Approvals (P1 Members / Demo, V5-21; Phase 2.1). Runs as the Super Admin (row-level security
 * checks the role again). Lists use a cursor (UUID v7 id = time order), never an offset.
 */
@Injectable()
export class MembersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly demo: DemoSettingService,
    private readonly live: LiveEvents,
    private readonly holds: HoldsService,
  ) {}

  async list(admin: AuthMember, input: ListQuery & { role?: MemberRole; status?: StateFilter; city?: string; kind?: CustomerKind; q?: string }): Promise<MembersPage> {
    await this.holds.openDue();
    const now = new Date();
    const where: Prisma.UserWhereInput = {
      ...A_MEMBER,
      ...(input.role ? { role: input.role } : {}),
      // As typed by the member: "junagadh" is Junagadh.
      ...(input.city ? { city: { equals: input.city, mode: 'insensitive' as const } } : {}),
      ...(input.kind ? { customerProfile: { is: { kinds: { has: input.kind } } } } : {}),
      AND: [input.status ? stateWhere(input.status, now) : {}, input.q ? memberSearch(this.config.hashSecret, input.q) : {}],
    };
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(
        admin.role,
        input,
        'desc',
        ({ where: from, ...rest }) => db.user.findMany({ where: { AND: [where, from] }, ...rest, select: ROW }),
        () => db.user.count({ where }),
      );
      return { ...page, items: page.items.map((row) => ({ ...view(row, now), email: row.email })) };
    });
  }

  /** Numbers of the whole Members page: always 4 small questions, whatever the number of members. */
  async summary(admin: AuthMember): Promise<MembersSummary> {
    await this.holds.openDue();
    return this.database.run(actorOf(admin), async (db) => {
      const groups = await db.user.groupBy({ by: ['role', 'status'], where: A_MEMBER, _count: true });
      const queue = await db.user.aggregate({ where: QUEUE, _count: true, _min: { createdAt: true } });
      const flagged = await db.user.count({ where: { AND: [QUEUE, checkWhere('flagged')] } });
      const newThisWeek = await db.user.count({ where: { ...A_MEMBER, createdAt: { gte: weekStart(new Date()) } } });
      const sum = (pick: (g: (typeof groups)[number]) => boolean) => groups.filter(pick).reduce((n, g) => n + g._count, 0);
      return {
        total: sum(() => true),
        newThisWeek,
        waiting: queue._count,
        flagged,
        oldestWaitingAt: queue._min.createdAt?.toISOString() ?? null,
        active: sum((g) => g.status === 'ACTIVE'),
        held: sum((g) => g.status === 'SUSPENDED' || g.status === 'BLOCKED'),
        roles: Object.fromEntries(MEMBER_ROLES.map((r) => [r, sum((g) => g.role === r)])) as Record<MemberRole, number>,
      };
    });
  }

  /**
   * The queue (P1 Demo, V5-21): accounts waiting for a decision. First the ones with a warning, then the ready ones; in
   * both groups the longest waiting first. `check` gives one group only.
   */
  async approvals(admin: AuthMember, input: ListQuery & { role?: MemberRole; q?: string; check?: QueueCheck; late?: '1' }): Promise<ApprovalsPage> {
    const now = new Date();
    const setting = await this.demo.current();
    const filters: Prisma.UserWhereInput = { AND: [QUEUE, lateWhere(input.late), input.role ? { role: input.role } : {}, input.q ? memberSearch(this.config.hashSecret, input.q) : {}] };
    const groups = input.check ? [input.check] : [...QUEUE_CHECKS];
    const where: Prisma.UserWhereInput = input.check ? { AND: [filters, checkWhere(input.check)] } : filters;
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(
        admin.role,
        input,
        'asc',
        async ({ where: from, orderBy, skip, take }) => {
          // The groups one after the other, in the direction we read, from the group of the row the screen stands on.
          let left = orderBy.id === 'asc' ? groups : [...groups].reverse();
          if (from.id && left.length > 1) {
            const at = await db.user.findUnique({ where: { id: input.cursor }, select: { reviewFlags: true } });
            left = left.slice(left.indexOf(at && at.reviewFlags.length > 0 ? 'flagged' : 'ready'));
          }
          const rows: Row[] = [];
          for (const [i, check] of left.entries()) {
            if (rows.length === take) break;
            const group: Prisma.UserWhereInput = { AND: [filters, checkWhere(check), i === 0 ? from : {}] };
            const found = await db.user.findMany({ where: group, orderBy, skip, take: take - rows.length, select: ROW });
            // Jumped over this whole group: the rest of the jump is in the next one.
            if (skip > 0) skip = found.length > 0 ? 0 : skip - (await db.user.count({ where: group }));
            rows.push(...found);
          }
          return rows;
        },
        () => db.user.count({ where }),
      );
      return {
        ...page,
        items: page.items.map((row) => ({ ...view(row, now), email: row.email, demoDays: DemoSettingService.daysFor(setting, row.role, row.demoDaysOwn) })),
      };
    });
  }

  async approvalsSummary(admin: AuthMember, late?: '1'): Promise<ApprovalsSummary> {
    return this.database.run(actorOf(admin), async (db) => {
      const groups = await db.user.groupBy({ by: ['role'], where: { AND: [QUEUE, lateWhere(late)] }, _count: true });
      const of = (role: MemberRole) => groups.find((g) => g.role === role)?._count ?? 0;
      return {
        total: groups.reduce((n, g) => n + g._count, 0),
        roles: Object.fromEntries(MEMBER_ROLES.map((r) => [r, of(r)])) as Record<MemberRole, number>,
      };
    });
  }

  async detail(admin: AuthMember, id: string): Promise<MemberDetail> {
    await this.holds.openDue();
    const now = new Date();
    const setting = await this.demo.current();
    return this.database.run(actorOf(admin), async (db) => {
      const user = await db.user.findFirst({
        where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } },
        select: { ...ROW, email: true, phoneEncrypted: true, twoFactorEnabledAt: true, customerProfile: { select: { kinds: true } }, mergedInto: { select: { id: true, fullName: true } }, ...CLOSED },
      });
      if (!user) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      const devices = await db.session.findMany({
        where: { userId: id, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { lastSeenAt: 'desc' },
        distinct: ['deviceId'],
        select: { deviceId: true, lastSeenAt: true, device: { select: { kind: true, label: true } } },
        take: 20,
      });
      const last = await db.session.findFirst({ where: { userId: id }, orderBy: { lastSeenAt: 'desc' }, select: { lastSeenAt: true } });
      const history = await db.auditLog.findMany({
        where: { entityType: 'user', entityId: id, action: { in: HISTORY_ACTIONS } },
        orderBy: { createdAt: 'desc' },
        take: HISTORY,
        select: { action: true, createdAt: true, details: true },
      });
      const rera = await db.reraNumber.findMany({ where: { userId: id, kind: 'RERA', status: { in: ['VERIFIED', 'WAITING'] } }, select: { number: true, status: true } });
      const place = await db.companyMember.findFirst({ where: { userId: id, leftAt: null }, select: { role: true, company: { select: { name: true, ownerId: true } } } });
      const plan = await db.subscription.findFirst({ where: { userId: id, state: { not: 'OFF' }, startsAt: { lte: now } }, orderBy: [{ endsAt: 'desc' }], select: { terms: true, endsAt: true } });
      const oldEmails = await oldEmailsOf(db, this.config.hashSecret, id);
      const state = accountView(user.status, user.demoEndsAt, user.demoStartedAt ?? user.createdAt, now);
      return {
        ...view(user, now),
        email: user.email,
        phone: user.phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', user.phoneEncrypted) : null,
        rera: { verified: rera.find((r) => r.status === 'VERIFIED')?.number ?? null, waiting: rera.find((r) => r.status === 'WAITING')?.number ?? null },
        team: place && { ownerId: place.company.ownerId, company: place.company.name, role: place.role },
        kinds: user.customerProfile?.kinds ?? [],
        plan: plan && { name: (plan.terms as unknown as PlanTerms).name, until: plan.endsAt.toISOString() },
        demoTotalDays: state.demo?.totalDays ?? null,
        demoEndsAt: user.demoEndsAt?.toISOString() ?? null,
        demoDays: DemoSettingService.daysFor(setting, user.role, user.demoDaysOwn),
        twoFactorOn: user.twoFactorEnabledAt !== null,
        devicesLoggedIn: devices.length,
        devices: devices.map((s) => ({ id: s.deviceId, kind: s.device.kind, label: s.device.label ?? '', lastSeenAt: s.lastSeenAt.toISOString() })),
        oldEmails: oldEmails.map((e) => ({ changeId: e.changeId, email: e.email, changedAt: e.changedAt.toISOString() })),
        mergedInto: user.mergedInto,
        closed: closedView(user),
        lastSeenAt: last?.lastSeenAt.toISOString() ?? null,
        history: history.map((h) => {
          const reason = (h.details as { reason?: unknown } | null)?.reason;
          return { action: h.action, at: h.createdAt.toISOString(), reason: typeof reason === 'string' ? reason : null };
        }),
      };
    });
  }

  /** "Manjoor": the waiting account gets the role's demo from now, or is simply open (Active). */
  async approve(admin: AuthMember, id: string, as: 'demo' | 'active'): Promise<void> {
    const setting = await this.demo.current();
    const opened = await this.database.run(actorOf(admin), async (db) => {
      const user = await db.user.findFirst({ where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } }, select: { role: true } });
      if (!user) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      const days = as === 'demo' ? DemoSettingService.daysFor(setting, user.role) : null;
      if (as === 'demo' && days === null) throw refuse('ROLE_HAS_NO_DEMO', HttpStatus.BAD_REQUEST);
      return this.open(db, admin, { id }, days);
    });
    if (opened.length === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
    this.tell(admin, opened);
  }

  /**
   * "Approve selected" (owner, 22 Dec 2026): several waiting accounts with one tap, only those without a warning. One that
   * was decided meanwhile, or got a warning, is left out and counted. "demo" = each role's own days; a role without a demo
   * is simply open.
   */
  async approveTogether(admin: AuthMember, ids: string[], as: 'demo' | 'active'): Promise<ApprovedTogether> {
    const setting = await this.demo.current();
    const byDays = new Map<number | null, MemberRole[]>();
    for (const role of MEMBER_ROLES) {
      const days = as === 'demo' ? DemoSettingService.daysFor(setting, role) : null;
      byDays.set(days, [...(byDays.get(days) ?? []), role]);
    }
    const opened = await this.database.run(actorOf(admin), async (db) => {
      const all: string[] = [];
      for (const [days, roles] of byDays) {
        all.push(...(await this.open(db, admin, { AND: [QUEUE, checkWhere('ready'), { id: { in: ids }, role: { in: roles } }] }, days)));
      }
      return all;
    });
    if (opened.length > 0) this.tell(admin, opened);
    return { approved: opened.length, skipped: ids.length - opened.length };
  }

  /**
   * Opens waiting accounts, with a demo of `days` or without one. Only a still waiting account changes, so two taps (or two
   * admins) never decide twice. The number of database questions does not grow with the number of accounts.
   */
  private async open(db: Prisma.TransactionClient, admin: AuthMember, where: Prisma.UserWhereInput, days: number | null): Promise<string[]> {
    const now = new Date();
    const users = await db.user.updateManyAndReturn({
      where: { AND: [where, { status: 'PENDING' }] },
      data: {
        rejectedAt: null,
        ...(days !== null
          ? { status: 'DEMO' as const, demoStartedAt: now, demoEndsAt: new Date(now.getTime() + days * DAY_MS) }
          : { status: 'ACTIVE' as const }),
      },
      select: { id: true, emailNormalized: true, phoneHash: true, reviewFlags: true, demoDaysOwn: true },
    });
    const ids = users.map((u) => u.id);
    if (ids.length === 0) return ids;
    if (days !== null) {
      // Days of this one member (a demo invite) win over the days of the role.
      if (users.some((u) => u.demoDaysOwn !== null)) {
        await db.$executeRaw`
          UPDATE users SET demo_ends_at = demo_started_at + demo_days_own * interval '24 hours'
          WHERE id = ANY(${ids}::uuid[]) AND demo_days_own IS NOT NULL`;
      }
      // This demo counts for "one person, one demo" too (V5-21).
      const devices = await db.device.findMany({
        where: { userId: { in: ids } },
        distinct: ['userId'],
        orderBy: { firstSeenAt: 'asc' },
        select: { userId: true, fingerprintHash: true },
      });
      const deviceOf = new Map(devices.map((d) => [d.userId, d.fingerprintHash]));
      await db.demoGrant.createMany({
        data: users.map((u) => ({
          userId: u.id,
          phoneHash: u.phoneHash ?? '',
          emailHash: keyedHash(this.config.hashSecret, 'demo-email', u.emailNormalized),
          deviceHash: deviceOf.get(u.id) ?? null,
        })),
      });
    }
    await writeAudit(
      db,
      users.map((u) => memberEntry(admin, 'member.approve', u.id, { as: days !== null ? 'demo' : 'active', ...(days !== null ? { days: u.demoDaysOwn ?? days } : {}), reviewFlags: u.reviewFlags })),
    );
    return ids;
  }

  /** "Namanjoor": the account stays waiting (contact screen), but leaves the queue. It can still be approved later. */
  async reject(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.change(admin, id, ['PENDING'], 'member.reject', reason, () => ({ rejectedAt: new Date() }), { rejectedAt: null });
  }

  /**
   * Suspend (`days`: opens by itself then; left out: until opened) or block (always until opened). The member stays logged
   * in but sees only that the account is on hold / blocked (Common p3).
   */
  async hold(admin: AuthMember, id: string, to: 'SUSPENDED' | 'BLOCKED', reason: string, days?: number): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const from: AccountStatus[] = ['PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED', to === 'SUSPENDED' ? 'BLOCKED' : 'SUSPENDED'];
    await this.change(admin, id, from, to === 'SUSPENDED' ? 'member.suspend' : 'member.block', reason, (user) => ({
      ...holdData(to, days),
      // Suspended -> blocked keeps the state from before the first hold.
      statusBeforeHold: user.status === 'SUSPENDED' || user.status === 'BLOCKED' ? user.statusBeforeHold : user.status,
    }), {}, days ? { days } : {});
  }

  /** Opens a suspended / blocked account again, in the state it had before (demo time is not made longer). */
  async restore(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      if ((await db.user.count({ where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } } })) === 0) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      const [opened] = await openAgain(db, Prisma.sql`id = ${id}::uuid`);
      if (!opened) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, memberEntry(admin, 'member.restore', id, { from: opened.from, to: opened.to, reason }));
    });
    this.tell(admin, [id]);
  }

  private async change(
    admin: AuthMember,
    id: string,
    from: AccountStatus[],
    action: AuditAction,
    reason: string,
    data: (user: { status: AccountStatus; statusBeforeHold: AccountStatus | null }) => Prisma.UserUpdateManyMutationInput,
    also: Prisma.UserWhereInput = {},
    details: Prisma.InputJsonObject = {},
  ): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const user = await db.user.findFirst({
        where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } },
        select: { status: true, statusBeforeHold: true },
      });
      if (!user) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      if (!from.includes(user.status)) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      const next = data(user);
      // Guarded by the state just read, so a change made meanwhile is never overwritten.
      const changed = await db.user.updateMany({ where: { id, status: user.status, ...also }, data: next });
      if (changed.count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, memberEntry(admin, action, id, { from: user.status, to: (next.status as string | undefined) ?? user.status, reason, ...details }));
    });
    this.tell(admin, [id]);
  }

  /** The member's open screens show the new state at once; the admin's other screens refresh the queue. */
  private tell(admin: AuthMember, ids: string[]): void {
    for (const id of ids) this.live.tell(id, 'session');
    this.live.tell(admin.userId, 'approvals');
  }
}
