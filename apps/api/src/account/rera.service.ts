import { HttpStatus, Injectable } from '@nestjs/common';
import { RERA_ROLES } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import { accountView } from '../auth/account-state.js';
import { AuthError } from '../auth/auth.errors.js';
import type { AuthMember } from '../auth/auth.service.js';
import { lateWhere, type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { deciderActor, tellDeciders } from './deciders.js';

const MAY_ASK: AccountStatus[] = ['ACTIVE', 'DEMO', 'DEMO_EXPIRED'];
const RIGHT = 'verify.rera';

/** What a builder / developer sees in Manage account. */
export interface ReraState {
  /** The number with the badge. */
  verified: string | null;
  waiting: string | null;
  /** The last number was refused, or the badge was taken away, and nothing was sent since. */
  refused: { number: string; reason: string } | null;
}

export const RERA_VIEWS = ['waiting', 'decided'] as const;
export type ReraView = (typeof RERA_VIEWS)[number];
export interface ReraRow {
  id: string;
  fullName: string;
  role: AccountRole;
  status: AccountStatus;
  city: string | null;
  number: string;
  askedAt: string;
  /** Another account sent this number too, or has its badge. */
  otherAccount: boolean;
  outcome: 'VERIFIED' | 'REFUSED' | 'REPLACED' | 'REMOVED' | null;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string | null;
  /** The badge was taken away and the member sent nothing since: it can be given back without asking the member. */
  canGiveAgain: boolean;
}

/**
 * RERA badge (P1 Members, P2 / P3 Company; Phase 2.6): the member writes the number, Super Admin or staff with the right
 * "verify.rera" checks it and gives the badge. One RERA number = one demo (V5-21): used again, the account gets a red mark.
 */
@Injectable()
export class ReraService {
  constructor(
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  async state(db: Db, userId: string): Promise<ReraState> {
    const rows = await db.reraNumber.findMany({
      where: { userId, status: { in: ['WAITING', 'VERIFIED', 'REFUSED', 'REMOVED'] } },
      orderBy: { id: 'desc' },
      take: 20,
      select: { number: true, status: true, reason: true },
    });
    const last = rows[0];
    return {
      verified: rows.find((r) => r.status === 'VERIFIED')?.number ?? null,
      waiting: rows.find((r) => r.status === 'WAITING')?.number ?? null,
      refused: last && (last.status === 'REFUSED' || last.status === 'REMOVED') ? { number: last.number, reason: last.reason ?? '' } : null,
    };
  }

  /** Never says whether another account has the number; the person who decides sees it. */
  async ask(member: AuthMember, number: string): Promise<void> {
    if (!MAY_ASK.includes(member.status) || !(RERA_ROLES as readonly AccountRole[]).includes(member.role)) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
    await this.database.run(this.self(member), async (db) => {
      await lock(db, `rera-ask:${member.userId}`);
      const now = await this.state(db, member.userId);
      if (now.waiting) throw new AuthError('RERA_WAITING', HttpStatus.CONFLICT);
      if (now.verified === number) throw new AuthError('RERA_SAME', HttpStatus.CONFLICT);
      await db.reraNumber.create({ data: { userId: member.userId, number } });
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'account.rera_ask', entityType: 'user', entityId: member.userId, details: { to: number } });
    });
    await this.markSecondDemo(member.userId, number);
    await tellDeciders(this.database, this.live, RIGHT);
  }

  async takeBack(member: AuthMember): Promise<void> {
    await this.database.run(this.self(member), async (db) => {
      const taken = await db.reraNumber.updateMany({ where: { userId: member.userId, status: 'WAITING' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
      if (taken.count === 0) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'account.rera_ask_back', entityType: 'user', entityId: member.userId });
    });
    await tellDeciders(this.database, this.live, RIGHT);
  }

  /** Waiting: the longest waiting first. Decided: the newest first. */
  async list(by: AuthMember, input: ListQuery & { view?: ReraView; only?: string; late?: '1' }): Promise<ListPage<ReraRow>> {
    const waiting = input.view !== 'decided';
    const where = waiting ? { ...(input.only ? { id: input.only } : {}), ...lateWhere(input.late), status: 'WAITING', user: { status: { not: 'CLOSED' as const } } } : { status: { in: ['VERIFIED', 'REFUSED', 'REPLACED', 'REMOVED'] } };
    const now = new Date();
    return this.database.run(deciderActor(by, RIGHT), async (db) => {
      const page = await readListPage(
        by.role,
        input,
        waiting ? 'asc' : 'desc',
        ({ where: from, ...rest }) =>
          db.reraNumber.findMany({
            where: { AND: [where, from] },
            ...rest,
            include: { user: { select: { fullName: true, role: true, status: true, city: true, demoEndsAt: true, demoStartedAt: true, createdAt: true } } },
          }),
        () => db.reraNumber.count({ where }),
      );
      const others = await db.reraNumber.findMany({
        where: { number: { in: page.items.map((r) => r.number) }, status: { in: ['WAITING', 'VERIFIED'] }, user: { status: { not: 'CLOSED' } } },
        select: { number: true, userId: true },
      });
      const removed = page.items.filter((r) => r.status === 'REMOVED').map((r) => r.userId);
      const newest = waiting ? [] : await db.reraNumber.findMany({ where: { userId: { in: removed }, status: { not: 'CANCELLED' } }, orderBy: [{ userId: 'asc' }, { id: 'desc' }], distinct: ['userId'], select: { id: true } });
      const deciders = await db.user.findMany({ where: { id: { in: page.items.flatMap((r) => r.decidedBy ?? []) } }, select: { id: true, fullName: true } });
      return {
        ...page,
        items: page.items.map((r) => ({
          id: r.id,
          fullName: r.user.fullName,
          role: r.user.role,
          status: accountView(r.user.status, r.user.demoEndsAt, r.user.demoStartedAt ?? r.user.createdAt, now).status,
          city: r.user.city,
          number: r.number,
          askedAt: r.createdAt.toISOString(),
          otherAccount: others.some((o) => o.number === r.number && o.userId !== r.userId),
          outcome: waiting ? null : (r.status as ReraRow['outcome']),
          decidedAt: r.decidedAt?.toISOString() ?? null,
          decidedBy: deciders.find((u) => u.id === r.decidedBy)?.fullName ?? null,
          reason: r.reason,
          canGiveAgain: r.status === 'REMOVED' && r.user.status !== 'CLOSED' && newest.some((n) => n.id === r.id),
        })),
      };
    });
  }

  /** The badge. A number carries one badge only; the member's older number is replaced. */
  async approve(by: AuthMember, id: string): Promise<void> {
    const userId = await this.database.run(deciderActor(by, RIGHT), async (db) => {
      const row = await db.reraNumber.findUnique({ where: { id } });
      if (!row) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await this.oneBadge(db, row);
      const now = new Date();
      await db.reraNumber.updateMany({ where: { userId: row.userId, status: 'VERIFIED' }, data: { status: 'REPLACED' } });
      const done = await db.reraNumber.updateMany({ where: { id, status: 'WAITING', user: { status: { not: 'CLOSED' } } }, data: { status: 'VERIFIED', decidedBy: by.userId, decidedAt: now } });
      if (done.count === 0) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: 'member.rera_give', entityType: 'user', entityId: row.userId, details: { to: row.number } });
      return row.userId;
    });
    await this.decided(userId);
  }

  /** A badge that was taken away comes back (owner, 24/12/2026): a new line, so the old one with its reason stays as it was. */
  async giveAgain(by: AuthMember, id: string): Promise<void> {
    const userId = await this.database.run(deciderActor(by, RIGHT), async (db) => {
      const row = await db.reraNumber.findUnique({ where: { id }, include: { user: { select: { status: true } } } });
      if (row?.status !== 'REMOVED' || row.user.status === 'CLOSED') throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await lock(db, `rera-ask:${row.userId}`);
      const newest = await db.reraNumber.findFirst({ where: { userId: row.userId, status: { not: 'CANCELLED' } }, orderBy: { id: 'desc' }, select: { id: true } });
      if (newest?.id !== id) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await this.oneBadge(db, row);
      await db.reraNumber.create({ data: { userId: row.userId, number: row.number, status: 'VERIFIED', createdAt: row.createdAt, decidedBy: by.userId, decidedAt: new Date() } });
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: 'member.rera_give', entityType: 'user', entityId: row.userId, details: { to: row.number } });
      return row.userId;
    });
    await this.decided(userId);
  }

  /** A number carries one badge only: refused while another open account has it. */
  private async oneBadge(db: Db, row: { userId: string; number: string }): Promise<void> {
    await lock(db, `rera:${row.number}`);
    const taken = await db.reraNumber.count({ where: { number: row.number, status: 'VERIFIED', userId: { not: row.userId }, user: { status: { not: 'CLOSED' } } } });
    if (taken > 0) throw new AuthError('RERA_TAKEN', HttpStatus.CONFLICT);
  }

  /** Not right: a waiting number gets no badge, or a badge is taken away. The member reads the reason. */
  async refuse(by: AuthMember, id: string, reason: string, from: 'WAITING' | 'VERIFIED'): Promise<void> {
    const userId = await this.database.run(deciderActor(by, RIGHT), async (db) => {
      const done = await db.reraNumber.updateMany({
        where: { id, status: from },
        data: { status: from === 'WAITING' ? 'REFUSED' : 'REMOVED', reason, decidedBy: by.userId, decidedAt: new Date() },
      });
      if (done.count === 0) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      const row = await db.reraNumber.findUniqueOrThrow({ where: { id }, select: { userId: true, number: true } });
      await writeAudit(db, {
        actorUserId: by.userId,
        actorRole: by.role,
        action: from === 'WAITING' ? 'member.rera_refuse' : 'member.rera_remove',
        entityType: 'user',
        entityId: row.userId,
        details: { to: row.number, reason },
      });
      return row.userId;
    });
    await this.decided(userId);
  }

  /** V5-21: the number was on another account that had a demo, and this one has or had a demo too: red mark, Super Admin decides. */
  private async markSecondDemo(userId: string, number: string): Promise<void> {
    await this.database.run({ kind: 'system', reason: 'one RERA number, one demo' }, async (db) => {
      const others = await db.reraNumber.findMany({ where: { number, userId: { not: userId } }, distinct: ['userId'], select: { userId: true } });
      if (others.length === 0) return;
      const had = await db.demoGrant.findMany({ where: { userId: { in: [userId, ...others.map((o) => o.userId)] } }, distinct: ['userId'], select: { userId: true } });
      if (!had.some((g) => g.userId === userId) || had.length < 2) return;
      await db.user.updateMany({ where: { id: userId, NOT: { reviewFlags: { has: 'RERA_USED_DEMO' } } }, data: { reviewFlags: { push: 'RERA_USED_DEMO' } } });
    });
  }

  private async decided(userId: string): Promise<void> {
    this.live.tell(userId, 'account');
    await tellDeciders(this.database, this.live, RIGHT);
  }

  private readonly self = (m: AuthMember): DbActor => ({ kind: 'member', userId: m.userId, role: m.role });
}

async function lock(db: Db, key: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
