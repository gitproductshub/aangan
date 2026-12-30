import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { LIMITS } from '@aangan/validation';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { newInviteCode } from '../auth/demo-invite.js';
import { DEFAULT_DEMO, DEMO_ROLES, type DemoRole, type DemoSetting, DemoSettingService } from '../auth/demo-setting.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { keyedHash } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { memberSearch } from '../search/member-search.js';
import { actorOf, DAY_MS, memberEntry, type MemberListView, QUEUE, refuse, ROW, view } from './members.service.js';

/** The lists of the Demo Manager (P1 Demo). Waiting members are in Approvals. */
export const DEMO_LISTS = ['running', 'ending', 'ended'] as const;
export type DemoList = (typeof DEMO_LISTS)[number];
export const DEMO_CHANGES = ['give', 'add', 'less', 'end', 'activate'] as const;
export type DemoChange = (typeof DEMO_CHANGES)[number];
/** "Ends soon" = in the next 3 days (P1 Demo). */
export const SOON_DAYS = 3;

export interface DemoSummary {
  running: number;
  ending: number;
  ended: number;
  waiting: number;
  /** Everybody who had a demo, and how many of them are Active now. */
  hadDemo: number;
  becameActive: number;
}
export interface DemoOverview {
  setting: DemoSetting;
  /** How Aangan came, for "Reset to default". */
  defaults: DemoSetting;
  summary: DemoSummary;
}
export interface DemoRow extends MemberListView {
  demoEndsAt: string | null;
  /** The days were chosen for this member alone. */
  ownDays: boolean;
}
/** "Apply to all" (preview first, then confirm): what the days of today would do with the running demos. */
export interface DemoApplyPreview {
  longer: number;
  shorter: number;
  /** Left alone: right already, own days, or the demo would be over at once. */
  same: number;
  own: number;
  wouldEnd: number;
}
export interface InviteRow {
  id: string;
  code: string;
  role: DemoRole;
  days: number;
  maxUses: number;
  uses: number;
  note: string | null;
  expiresAt: string;
  createdAt: string;
  state: 'OPEN' | 'USED_UP' | 'OVER' | 'ENDED';
}
export interface NewInvite {
  role: DemoRole;
  days: number;
  maxUses: number;
  validDays: number;
  note?: string;
}

const ENTRY: Record<DemoChange, AuditAction> = {
  give: 'member.demo_give',
  add: 'member.demo_add',
  less: 'member.demo_less',
  end: 'member.demo_end',
  activate: 'member.activate',
};
const IN_ROLES = { in: [...DEMO_ROLES] };

function listWhere(list: DemoList, now: Date): Prisma.UserWhereInput {
  const soon = new Date(now.getTime() + SOON_DAYS * DAY_MS);
  switch (list) {
    case 'running':
      return { role: IN_ROLES, status: 'DEMO', demoEndsAt: { gt: now } };
    case 'ending':
      return { role: IN_ROLES, status: 'DEMO', demoEndsAt: { gt: now, lte: soon } };
    case 'ended':
      return { role: IN_ROLES, OR: [{ status: 'DEMO_EXPIRED' }, { status: 'DEMO', demoEndsAt: { lte: now } }] };
  }
}

/** Super Admin > Settings > Demo (P1 Demo, Phase 2.3): the rules, the Demo Manager, one member's own demo, the invites. */
@Injectable()
export class DemoService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly demo: DemoSettingService,
    private readonly live: LiveEvents,
  ) {}

  async overview(admin: AuthMember): Promise<DemoOverview> {
    const setting = await this.demo.current();
    const now = new Date();
    const summary = await this.database.run(actorOf(admin), async (db) => {
      const hadDemo = { role: IN_ROLES, demoEndsAt: { not: null }, status: { not: 'CLOSED' as const } };
      return {
        running: await db.user.count({ where: listWhere('running', now) }),
        ending: await db.user.count({ where: listWhere('ending', now) }),
        ended: await db.user.count({ where: listWhere('ended', now) }),
        waiting: await db.user.count({ where: QUEUE }),
        hadDemo: await db.user.count({ where: hadDemo }),
        becameActive: await db.user.count({ where: { ...hadDemo, status: 'ACTIVE' } }),
      };
    });
    return { setting, defaults: DEFAULT_DEMO, summary };
  }

  /** New rules: for new members only. Demos that run now stay as they are (P1 Demo). */
  async changeSetting(admin: AuthMember, next: DemoSetting, reason: string): Promise<DemoSetting> {
    const twoFactorVerifiedAt = await this.twoFactor.requireFresh(admin);
    await this.demo.change({ userId: admin.userId, twoFactorVerifiedAt, reason }, next);
    return this.demo.current();
  }

  async members(admin: AuthMember, input: ListQuery & { list: DemoList; q?: string; only?: string }): Promise<ListPage<DemoRow>> {
    const now = new Date();
    const where: Prisma.UserWhereInput = { AND: [listWhere(input.list, now), input.only ? { id: input.only } : {}, input.q ? memberSearch(this.config.hashSecret, input.q) : {}] };
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(
        admin.role,
        input,
        'desc',
        ({ where: from, ...rest }) => db.user.findMany({ where: { AND: [where, from] }, ...rest, select: ROW }),
        () => db.user.count({ where }),
      );
      return {
        ...page,
        items: page.items.map((row) => ({
          ...view(row, now),
          email: row.email,
          demoEndsAt: row.demoEndsAt?.toISOString() ?? null,
          ownDays: row.demoDaysOwn !== null,
        })),
      };
    });
  }

  /**
   * One member's own demo (P1 Demo: give, longer, shorter, end now, make Active). Only the state the screen showed can
   * change: a demo that ended meanwhile is not made longer by mistake, but given again on purpose.
   */
  async changeMember(admin: AuthMember, id: string, change: DemoChange, days: number, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      const now = new Date();
      const user = await db.user.findFirst({
        where: { id, role: IN_ROLES },
        select: { status: true, demoEndsAt: true, demoStartedAt: true, createdAt: true, emailNormalized: true, phoneHash: true },
      });
      if (!user) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      const running = user.status === 'DEMO' && user.demoEndsAt !== null && user.demoEndsAt > now;
      const ended = user.status === 'DEMO_EXPIRED' || (user.status === 'DEMO' && !running);
      if (change === 'give' ? !ended : change === 'activate' ? !running && !ended : !running) {
        throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      }
      const data: Prisma.UserUpdateManyMutationInput = {};
      let endsAt = user.demoEndsAt ?? now;
      if (change === 'activate') data.status = 'ACTIVE';
      else {
        const start = change === 'give' ? now : (user.demoStartedAt ?? user.createdAt);
        if (change === 'give') endsAt = new Date(now.getTime() + days * DAY_MS);
        if (change === 'add') endsAt = new Date(endsAt.getTime() + days * DAY_MS);
        if (change === 'less') endsAt = new Date(endsAt.getTime() - days * DAY_MS);
        if (change === 'end') endsAt = now;
        if (change === 'less' && endsAt <= now) throw refuse('DEMO_TOO_SHORT', HttpStatus.CONFLICT);
        if (endsAt.getTime() - now.getTime() > LIMITS.demoDays * DAY_MS) throw refuse('DEMO_TOO_LONG', HttpStatus.CONFLICT);
        Object.assign(data, { status: 'DEMO', demoStartedAt: start, demoEndsAt: endsAt, demoDaysOwn: Math.min(1000, Math.max(1, Math.round((endsAt.getTime() - start.getTime()) / DAY_MS))) });
      }
      // Guarded by the state just read, so a change made meanwhile is never overwritten.
      const changed = await db.user.updateMany({ where: { id, status: user.status, demoEndsAt: user.demoEndsAt }, data });
      if (changed.count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      if (change === 'give') await this.remember(db, id, user);
      const details = { reason, endWas: user.demoEndsAt?.toISOString() ?? null, ...(change === 'activate' ? {} : { endNow: endsAt.toISOString() }) };
      await writeAudit(db, memberEntry(admin, ENTRY[change], id, change === 'end' || change === 'activate' ? details : { ...details, days }));
    });
    this.live.tell(id, 'session');
    this.live.tell(admin.userId, 'approvals');
  }

  /** What "Apply to all" would do now. */
  async applyPreview(admin: AuthMember): Promise<DemoApplyPreview> {
    const setting = await this.demo.current();
    return this.database.run(actorOf(admin), async (db) => {
      const [row] = await db.$queryRaw<Record<keyof DemoApplyPreview, bigint>[]>`
        SELECT
          count(*) FILTER (WHERE own) AS own,
          count(*) FILTER (WHERE NOT own AND same) AS same,
          count(*) FILTER (WHERE NOT own AND NOT same AND ends > demo_ends_at) AS longer,
          count(*) FILTER (WHERE NOT own AND NOT same AND ends < demo_ends_at AND ends > now()) AS shorter,
          count(*) FILTER (WHERE NOT own AND NOT same AND ends <= now()) AS "wouldEnd"
        FROM (${running(setting)}) d`;
      const n = (key: keyof DemoApplyPreview) => Number(row?.[key] ?? 0);
      return { longer: n('longer'), shorter: n('shorter'), same: n('same'), own: n('own'), wouldEnd: n('wouldEnd') };
    });
  }

  /**
   * "Apply to all" (P1 Demo): the days of today for every running demo without own days, counted from its start. A demo that
   * would be over at once keeps its old end, so nobody is locked out by a change of the rules. `expect` = the number the
   * preview showed; another number now = nothing changes.
   */
  async applyToAll(admin: AuthMember, expect: number): Promise<{ changed: number }> {
    await this.twoFactor.requireFresh(admin);
    const setting = await this.demo.current();
    const ids = await this.database.run(actorOf(admin), async (db) => {
      const rows = await db.$queryRaw<{ id: string }[]>`
        UPDATE users u SET demo_ends_at = d.ends, updated_at = now()
        FROM (${running(setting)}) d
        WHERE u.id = d.id AND NOT d.own AND NOT d.same AND d.ends > now()
          AND u.status = 'DEMO' AND u.demo_ends_at = d.demo_ends_at
        RETURNING u.id`;
      if (rows.length !== expect) throw refuse('DEMO_COUNT_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, {
        actorUserId: admin.userId,
        actorRole: admin.role,
        action: 'demo.apply_all',
        entityType: 'platform_setting',
        entityId: 'demo.config',
        details: { changed: rows.length, platformDays: setting.platformDays, days: setting.days },
      });
      return rows.map((r) => r.id);
    });
    for (const id of ids) this.live.tell(id, 'session');
    this.live.tell(admin.userId, 'approvals');
    return { changed: ids.length };
  }

  async invites(admin: AuthMember, query: ListQuery): Promise<ListPage<InviteRow>> {
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(
        admin.role,
        query,
        'desc',
        (args) => db.demoInvite.findMany(args),
        () => db.demoInvite.count(),
      );
      return { ...page, items: page.items.map(inviteRow) };
    });
  }

  async newInvite(admin: AuthMember, input: NewInvite): Promise<InviteRow> {
    await this.twoFactor.requireFresh(admin);
    return this.database.run(actorOf(admin), async (db) => {
      const invite = await db.demoInvite.create({
        data: {
          code: newInviteCode(),
          role: input.role,
          days: input.days,
          maxUses: input.maxUses,
          note: input.note || null,
          expiresAt: new Date(Date.now() + input.validDays * DAY_MS),
          createdBy: admin.userId,
        },
      });
      await writeAudit(db, {
        actorUserId: admin.userId,
        actorRole: admin.role,
        action: 'demo.invite_new',
        entityType: 'demo_invite',
        entityId: invite.id,
        details: { role: input.role, days: input.days, maxUses: input.maxUses, expiresAt: invite.expiresAt.toISOString() },
      });
      return inviteRow(invite);
    });
  }

  /** The code stops working at once; members who came with it keep their demo. */
  async endInvite(admin: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const ended = await db.demoInvite.updateMany({ where: { id, endedAt: null }, data: { endedAt: new Date() } });
      if (ended.count === 0) throw refuse('INVITE_ENDED', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'demo.invite_end', entityType: 'demo_invite', entityId: id });
    });
  }

  /** This demo counts for "one person, one demo" too (V5-21). */
  private async remember(db: Db, userId: string, user: { emailNormalized: string; phoneHash: string | null }): Promise<void> {
    const device = await db.device.findFirst({ where: { userId }, orderBy: { firstSeenAt: 'asc' }, select: { fingerprintHash: true } });
    await db.demoGrant.create({
      data: {
        userId,
        phoneHash: user.phoneHash ?? '',
        emailHash: keyedHash(this.config.hashSecret, 'demo-email', user.emailNormalized),
        deviceHash: device?.fingerprintHash ?? null,
      },
    });
  }
}

/** Every running demo with the end it would have by the days of today; under one hour of difference is the same end. */
function running(setting: DemoSetting): Prisma.Sql {
  const days = Prisma.join(DEMO_ROLES.map((role) => Prisma.sql`(${role}::account_role, ${DemoSettingService.daysFor(setting, role)}::int)`));
  return Prisma.sql`
    SELECT id, demo_ends_at, own, ends, abs(extract(epoch FROM ends - demo_ends_at)) < 3600 AS same
    FROM (
      SELECT u.id, u.demo_ends_at, u.demo_days_own IS NOT NULL AS own,
        date_trunc('milliseconds', COALESCE(u.demo_started_at, u.created_at) + r.days * interval '24 hours') AS ends
      FROM users u JOIN (VALUES ${days}) AS r(role, days) ON r.role = u.role
      WHERE u.status = 'DEMO' AND u.demo_ends_at > now()
    ) x`;
}

type InviteRecord = Prisma.DemoInviteGetPayload<object>;
export function inviteRow(i: InviteRecord): InviteRow {
  const state = i.endedAt ? 'ENDED' : i.uses >= i.maxUses ? 'USED_UP' : i.expiresAt.getTime() <= Date.now() ? 'OVER' : 'OPEN';
  return {
    id: i.id,
    code: i.code,
    role: i.role as DemoRole,
    days: i.days,
    maxUses: i.maxUses,
    uses: i.uses,
    note: i.note,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
    state,
  };
}
