import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { RERA_ROLES } from '@aangan/validation';
import { actorOf, withTests } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import { accountView } from '../auth/account-state.js';
import { AuthError } from '../auth/auth.errors.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText } from '../common/crypto.js';
import { lateWhere, type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { type Names, names } from '../listings/listing-view.js';
import { LiveEvents } from '../live/live-events.js';
import { teamNames, tellDeciders } from './deciders.js';
import { fullPhone, maskPhone } from './phone-change.service.js';

/** Whose number it is: RERA of a builder / developer, or the shop of a vendor, checked by its name and address (P6 "Verified badge"; Phase 8.4). */
export type BadgeKind = 'RERA' | 'SHOP';
const BADGE = {
  RERA: { roles: RERA_ROLES as readonly AccountRole[], right: 'verify.rera', audit: 'rera' },
  SHOP: { roles: ['VENDOR'] as readonly AccountRole[], right: 'verify.vendor', audit: 'shop' },
} as const;
const MAY_ASK: AccountStatus[] = ['ACTIVE', 'DEMO', 'DEMO_EXPIRED'];

/** What a builder / developer sees in Manage account, a vendor in "My shop". */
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
  /** A shop to look at (Phase 8.4): its page, the number to call, what it does. */
  shop: { id: string; phone: string | null; categories: Names[] } | null;
}

/**
 * RERA badge (P1 Members, P2 / P3 Company; Phase 2.6): the member writes the number, Super Admin or staff with the right
 * "verify.rera" checks it and gives the badge. One RERA number = one demo (V5-21): used again, the account gets a red mark.
 * The badge of a shop goes the same way, with the right "verify.vendor" (Phase 9.1); the database checks both too.
 */
@Injectable()
export class ReraService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  async state(db: Db, userId: string, kind: BadgeKind = 'RERA'): Promise<ReraState> {
    const rows = await db.reraNumber.findMany({
      where: { userId, kind, status: { in: ['WAITING', 'VERIFIED', 'REFUSED', 'REMOVED'] } },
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
  async ask(member: AuthMember, number: string, kind: BadgeKind = 'RERA'): Promise<void> {
    if (!MAY_ASK.includes(member.status) || !BADGE[kind].roles.includes(member.role)) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
    await this.database.run(actorOf(member), async (db) => {
      await lock(db, `rera-ask:${member.userId}`);
      const now = await this.state(db, member.userId, kind);
      if (now.waiting) throw new AuthError('RERA_WAITING', HttpStatus.CONFLICT);
      if (now.verified === number) throw new AuthError('RERA_SAME', HttpStatus.CONFLICT);
      await db.reraNumber.create({ data: { userId: member.userId, kind, number } });
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: `account.${BADGE[kind].audit}_ask`, entityType: 'user', entityId: member.userId, details: { to: number } });
    });
    if (kind === 'RERA') await this.markSecondDemo(member.userId, number);
    await tellDeciders(this.database, this.live, BADGE[kind].right);
  }

  async takeBack(member: AuthMember, kind: BadgeKind = 'RERA'): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      const taken = await db.reraNumber.updateMany({ where: { userId: member.userId, kind, status: 'WAITING' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
      if (taken.count === 0) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: `account.${BADGE[kind].audit}_ask_back`, entityType: 'user', entityId: member.userId });
    });
    await tellDeciders(this.database, this.live, BADGE[kind].right);
  }

  /** Waiting: the longest waiting first. Decided: the newest first. */
  async list(by: AuthMember, input: ListQuery & { view?: ReraView; only?: string; late?: '1'; test?: boolean }, kind: BadgeKind = 'RERA'): Promise<ListPage<ReraRow>> {
    const waiting = input.view !== 'decided';
    // The shops of the test accounts are a list of their own, never between the real ones.
    const user = input.test ? { isTest: true } : {};
    const where = waiting ? { kind, ...(input.only ? { id: input.only } : {}), ...lateWhere(input.late), status: 'WAITING', user: { ...user, status: { not: 'CLOSED' as const } } } : { kind, user, status: { in: ['VERIFIED', 'REFUSED', 'REPLACED', 'REMOVED'] } };
    const now = new Date();
    return this.database.run(input.test || input.only ? this.decider(by, kind) : actorOf(by), async (db) => {
      const page = await readListPage(
        by.role,
        input,
        waiting ? 'asc' : 'desc',
        ({ where: from, ...rest }) =>
          db.reraNumber.findMany({
            where: { AND: [where, from] },
            ...rest,
            include: { user: { select: { fullName: true, role: true, status: true, city: true, demoEndsAt: true, demoStartedAt: true, createdAt: true, phoneEncrypted: true, vendorShop: { select: { id: true, name: true, address: true, categories: { orderBy: { categoryId: 'asc' }, select: { category: { select: { nameEn: true, nameHi: true, nameGu: true } } } } } } } } },
          }),
        () => db.reraNumber.count({ where }),
      );
      const others = await db.reraNumber.findMany({
        where: { kind, number: { in: page.items.map((r) => r.number), mode: 'insensitive' }, status: { in: ['WAITING', 'VERIFIED'] }, user: { status: { not: 'CLOSED' } } },
        select: { number: true, userId: true },
      });
      const removed = page.items.filter((r) => r.status === 'REMOVED').map((r) => r.userId);
      const newest = waiting ? [] : await db.reraNumber.findMany({ where: { kind, userId: { in: removed }, status: { not: 'CANCELLED' } }, orderBy: [{ userId: 'asc' }, { id: 'desc' }], distinct: ['userId'], select: { id: true } });
      const deciders = await teamNames(db, page.items.map((r) => r.decidedBy));
      const show = by.role === 'SUPER_ADMIN' ? (phone: string | null) => phone : (phone: string | null) => phone && maskPhone(phone);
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
          otherAccount: others.some((o) => same(o.number, r.number) && o.userId !== r.userId),
          outcome: waiting ? null : (r.status as ReraRow['outcome']),
          decidedAt: r.decidedAt?.toISOString() ?? null,
          decidedBy: deciders.get(r.decidedBy) ?? null,
          reason: r.reason,
          canGiveAgain: r.status === 'REMOVED' && r.user.status !== 'CLOSED' && newest.some((n) => n.id === r.id) && (kind === 'RERA' || r.number === shopIdentity(r.user.vendorShop)),
          shop: r.user.vendorShop && {
            id: r.user.vendorShop.id,
            phone: show(this.phoneOf(r.user)),
            categories: r.user.vendorShop.categories.map((c) => names(c.category)),
          },
        })),
      };
    });
  }

  /** "Show number" of a shop, to call it; who asked is written down. */
  shopPhone(by: AuthMember, id: string): Promise<{ phone: string }> {
    return this.database.run(this.decider(by, 'SHOP'), async (db) => {
      const row = await db.reraNumber.findUnique({ where: { id, kind: 'SHOP' }, select: { userId: true, user: { select: { phoneEncrypted: true } } } });
      const phone = row && this.phoneOf(row.user);
      if (!row || !phone) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: 'member.phone_show', entityType: 'user', entityId: row.userId });
      return { phone: fullPhone(phone) };
    });
  }

  /** The badge. A number carries one badge only; the member's older number is replaced. */
  async approve(by: AuthMember, id: string, kind: BadgeKind = 'RERA'): Promise<void> {
    const userId = await this.database.run(this.decider(by, kind), async (db) => {
      const row = await db.reraNumber.findUnique({ where: { id, kind } });
      if (!row) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await this.oneBadge(db, row);
      const now = new Date();
      await db.reraNumber.updateMany({ where: { userId: row.userId, kind, status: 'VERIFIED' }, data: { status: 'REPLACED' } });
      const done = await db.reraNumber.updateMany({ where: { id, status: 'WAITING', user: { status: { not: 'CLOSED' } } }, data: { status: 'VERIFIED', decidedBy: by.userId, decidedAt: now } });
      if (done.count === 0) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: `member.${BADGE[kind].audit}_give`, entityType: 'user', entityId: row.userId, details: { to: row.number } });
      return row.userId;
    });
    await this.decided(userId, kind);
  }

  /** A badge that was taken away comes back (owner, 24/12/2026): a new line, so the old one with its reason stays as it was. */
  async giveAgain(by: AuthMember, id: string, kind: BadgeKind = 'RERA'): Promise<void> {
    const userId = await this.database.run(this.decider(by, kind), async (db) => {
      const row = await db.reraNumber.findUnique({ where: { id, kind }, include: { user: { select: { status: true, vendorShop: { select: { name: true, address: true } } } } } });
      // A shop that has another name or address by now is asked and checked again.
      const now = row?.user.vendorShop;
      if (row?.status !== 'REMOVED' || row.user.status === 'CLOSED' || (kind === 'SHOP' && row.number !== shopIdentity(now))) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await lock(db, `rera-ask:${row.userId}`);
      const newest = await db.reraNumber.findFirst({ where: { userId: row.userId, kind, status: { not: 'CANCELLED' } }, orderBy: { id: 'desc' }, select: { id: true } });
      if (newest?.id !== id) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      await this.oneBadge(db, row);
      await db.reraNumber.create({ data: { userId: row.userId, kind, number: row.number, status: 'VERIFIED', createdAt: row.createdAt, decidedBy: by.userId, decidedAt: new Date() } });
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: `member.${BADGE[kind].audit}_give`, entityType: 'user', entityId: row.userId, details: { to: row.number } });
      return row.userId;
    });
    await this.decided(userId, kind);
  }

  /** A number carries one badge only: refused while another open account has it. */
  private async oneBadge(db: Db, row: { userId: string; kind: string; number: string }): Promise<void> {
    await lock(db, `rera:${row.number.toLowerCase()}`);
    const taken = await db.reraNumber.count({ where: { kind: row.kind, number: { in: [row.number], mode: 'insensitive' }, status: 'VERIFIED', userId: { not: row.userId }, user: { status: { not: 'CLOSED' } } } });
    if (taken > 0) throw new AuthError('RERA_TAKEN', HttpStatus.CONFLICT);
  }

  /** Not right: a waiting number gets no badge, or a badge is taken away. The member reads the reason. */
  async refuse(by: AuthMember, id: string, reason: string, from: 'WAITING' | 'VERIFIED', kind: BadgeKind = 'RERA'): Promise<void> {
    const userId = await this.database.run(this.decider(by, kind), async (db) => {
      const done = await db.reraNumber.updateMany({
        where: { id, kind, status: from },
        data: { status: from === 'WAITING' ? 'REFUSED' : 'REMOVED', reason, decidedBy: by.userId, decidedAt: new Date() },
      });
      if (done.count === 0) throw new AuthError('RERA_GONE', HttpStatus.CONFLICT);
      const row = await db.reraNumber.findUniqueOrThrow({ where: { id }, select: { userId: true, number: true } });
      await writeAudit(db, {
        actorUserId: by.userId,
        actorRole: by.role,
        action: `member.${BADGE[kind].audit}_${from === 'WAITING' ? 'refuse' : 'remove'}`,
        entityType: 'user',
        entityId: row.userId,
        details: { to: row.number, reason },
      });
      return row.userId;
    });
    await this.decided(userId, kind);
  }

  /** V5-21: the number was on another account that had a demo, and this one has or had a demo too: red mark, Super Admin decides. */
  private async markSecondDemo(userId: string, number: string): Promise<void> {
    await this.database.run({ kind: 'system', reason: 'one RERA number, one demo' }, async (db) => {
      const others = await db.reraNumber.findMany({ where: { kind: 'RERA', number, userId: { not: userId } }, distinct: ['userId'], select: { userId: true } });
      if (others.length === 0) return;
      const had = await db.demoGrant.findMany({ where: { userId: { in: [userId, ...others.map((o) => o.userId)] } }, distinct: ['userId'], select: { userId: true } });
      if (!had.some((g) => g.userId === userId) || had.length < 2) return;
      await db.user.updateMany({ where: { id: userId, NOT: { reviewFlags: { has: 'RERA_USED_DEMO' } } }, data: { reviewFlags: { push: 'RERA_USED_DEMO' } } });
    });
  }

  private async decided(userId: string, kind: BadgeKind): Promise<void> {
    // A RERA badge belongs to the account, that of a shop to what everybody sees of it: "My shop" reads again.
    this.live.tell(userId, kind === 'SHOP' ? 'listings' : 'account');
    await tellDeciders(this.database, this.live, BADGE[kind].right);
  }

  private readonly phoneOf = (user: { phoneEncrypted: string | null }) => user.phoneEncrypted && decryptText(this.config.hashSecret, 'phone', user.phoneEncrypted);

  /** Super Admin tries the badge of a shop with the test vendors too. */
  private readonly decider = (by: AuthMember, kind: BadgeKind): DbActor => (kind === 'SHOP' && by.role === 'SUPER_ADMIN' ? withTests(by) : actorOf(by));
}

/** What is checked of a shop: its name and address together. null = something of it is missing. */
export const shopIdentity = (shop: { name: string | null; address: string | null } | null | undefined): string | null => (shop?.name && shop.address ? `${shop.name}, ${shop.address}` : null);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
async function lock(db: Db, key: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
