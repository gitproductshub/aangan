import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { retiredEmailHash, retiredEmailOwner } from '../auth/retired-email.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { writeAudit } from '../audit/audit.js';
import { cleanEmail, isDisposableEmail, normalizeEmail } from '../common/email.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { LiveEvents } from '../live/live-events.js';
import { actorOf, memberEntry, refuse } from './members.service.js';

export interface TeamRow {
  id: string;
  fullName: string;
  email: string;
  /** false = access closed. */
  open: boolean;
  /** The authenticator is set up (after the first login). */
  twoFactorOn: boolean;
  lastSeenAt: string | null;
  createdAt: string;
  /** The Super Admin who is looking. */
  me: boolean;
}

/**
 * Super Admin > Settings > "Super Admins" (owner, 17 Dec 2026; Phase 2.4). A new Super Admin is a new account: an email that
 * already has one is refused, because a role never changes. There is no password to give: the person logs in with the code
 * to this email and sets up the authenticator. Nobody closes his own access, so one open Super Admin always stays.
 */
@Injectable()
export class TeamService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly live: LiveEvents,
  ) {}

  async list(admin: AuthMember, query: ListQuery): Promise<ListPage<TeamRow>> {
    return this.database.run(actorOf(admin), async (db) => {
      const where = { role: 'SUPER_ADMIN' as const };
      const page = await readListPage(
        admin.role,
        query,
        'asc',
        (args) =>
          db.user.findMany({
            ...args,
            where: { AND: [where, args.where] },
            select: { id: true, fullName: true, email: true, status: true, twoFactorEnabledAt: true, createdAt: true },
          }),
        () => db.user.count({ where }),
      );
      const seen = await db.session.groupBy({ by: ['userId'], where: { userId: { in: page.items.map((u) => u.id) } }, _max: { lastSeenAt: true } });
      const last = new Map(seen.map((s) => [s.userId, s._max.lastSeenAt]));
      return {
        ...page,
        items: page.items.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          open: u.status === 'ACTIVE',
          twoFactorOn: u.twoFactorEnabledAt !== null,
          lastSeenAt: last.get(u.id)?.toISOString() ?? null,
          createdAt: u.createdAt.toISOString(),
          me: u.id === admin.userId,
        })),
      };
    });
  }

  async addSuperAdmin(admin: AuthMember, input: { fullName: string; email: string }): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    if (isDisposableEmail(input.email)) throw refuse('TEAM_EMAIL_USED', HttpStatus.CONFLICT);
    const email = cleanEmail(input.email);
    const emailNormalized = normalizeEmail(email);
    await this.database.run(actorOf(admin), async (db) => {
      await this.stillOpen(db, admin);
      const taken =
        (await db.user.findUnique({ where: { emailNormalized }, select: { id: true } })) !== null ||
        (await retiredEmailOwner(db, retiredEmailHash(this.config.hashSecret, emailNormalized))) !== null;
      if (taken) throw refuse('TEAM_EMAIL_USED', HttpStatus.CONFLICT);
      const user = await db.user.create({
        data: { role: 'SUPER_ADMIN', status: 'ACTIVE', fullName: input.fullName, email, emailNormalized },
        select: { id: true },
      });
      await writeAudit(db, memberEntry(admin, 'team.super_admin_add', user.id, {}));
    });
  }

  /** Every login of this Super Admin ends at once; the account and everything it did stay. */
  async closeAccess(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    if (id === admin.userId) throw refuse('TEAM_NOT_YOURSELF', HttpStatus.CONFLICT);
    await this.database.run(actorOf(admin), async (db) => {
      await this.stillOpen(db, admin);
      const closed = await db.user.updateMany({ where: { id, role: 'SUPER_ADMIN', status: 'ACTIVE' }, data: { status: 'BLOCKED' } });
      if (closed.count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await db.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'access_closed' } });
      await writeAudit(db, memberEntry(admin, 'team.access_close', id, { reason }));
    });
    this.live.tell(id, 'session');
  }

  /** Also for a Super Admin who locked the account with the "not you?" link of the email. */
  async openAccess(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      await this.stillOpen(db, admin);
      const opened = await db.user.updateMany({
        where: { id, role: 'SUPER_ADMIN', status: { in: ['BLOCKED', 'SUSPENDED'] } },
        data: { status: 'ACTIVE', statusBeforeHold: null, suspendedUntil: null, reviewFlags: [] },
      });
      if (opened.count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, memberEntry(admin, 'team.access_open', id, { reason }));
    });
  }

  /** One change of the team at a time, and only by somebody whose own access is open: two Super Admins closing each other at the same moment never leave nobody. */
  private async stillOpen(db: Db, admin: AuthMember): Promise<void> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('team', 0))`;
    if ((await db.user.count({ where: { id: admin.userId, status: 'ACTIVE' } })) === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
  }
}
