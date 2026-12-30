import { HttpStatus, Inject, Injectable, SetMetadata } from '@nestjs/common';
import { pageSizeFor } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import { keyedHash, randomToken, timeId } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { LiveEvents } from '../live/live-events.js';
import { AuthError } from './auth.errors.js';
import type { AuthMember } from './auth.service.js';
import { accountOf } from './company-team.js';

export const FOR_A_LOOK = 'aangan:forALook';
/** Also answered while staff look at a member's screens (Phase 9.6). Without it nothing is: what is not marked stays private. Only for a GET that gives nothing private. */
export const ForALook = () => SetMetadata(FOR_A_LOOK, true);
export const FOR_A_PRIVATE_LOOK = 'aangan:forAPrivateLook';
/** The private book of a broker: answered only in a look that Super Admin opened as private (V3-10; Phase 10.8). Only for a GET. */
export const ForAPrivateLook = () => SetMetadata(FOR_A_PRIVATE_LOOK, true);
export const ENDS_A_LOOK = 'aangan:endsALook';
/** The way out of a look: the one thing that may be sent while it is open. */
export const EndsALook = () => SetMetadata(ENDS_A_LOOK, true);

/** It ends by itself (DECISIONS.md, Part 9, rule 10); the database refuses a longer one. */
export const LOOK_MINUTES = 15;
const SYSTEM: DbActor = { kind: 'system', reason: 'look at a member' };

/**
 * "View as user" (P7; Phase 9.6; Super Admin: Phase 10.7): he sees the screens of one member, and can change nothing. Tied to their own login, which is looked
 * at first each time. Three locks: only GET, only routes marked `ForALook`, and a read-only database in which the private tables are shut.
 * `private` (V3-10; Phase 10.8): Super Admin, a broker he chose in "Broker private data": his book opens too, also only to look.
 */
@Injectable()
export class LookService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  /** Opens it; gives the token for its cookie. The database asks once more whether he may, and whether it is a member of his. */
  async open(by: AuthMember, id: string, reason: string, isPrivate = false): Promise<string> {
    // Staff with the right (the route asked for it already) and Super Admin (Phase 10.7).
    if ((by.role !== 'STAFF' && by.role !== 'SUPER_ADMIN') || by.look || (isPrivate && by.role !== 'SUPER_ADMIN')) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
    const token = randomToken();
    const now = new Date();
    const actor: DbActor = { kind: 'member', userId: by.userId, role: by.role };
    await this.database.run(actor, async (db) => {
      const user = await db.user.findFirst({ where: { id, role: { in: ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'] }, isHouse: false, status: { not: 'CLOSED' } }, select: { id: true } });
      if (!user) throw new AuthError('NOT_ALLOWED', HttpStatus.NOT_FOUND);
      if (isPrivate && !(await privateOpen(db, id))) throw new AuthError('PRIVATE_SHUT', HttpStatus.CONFLICT);
      await db.memberLook.updateMany({ where: { sessionId: by.sessionId, endedAt: null }, data: { endedAt: now } });
      await db.memberLook.create({ data: { id: timeId(), tokenHash: this.hash(token), sessionId: by.sessionId, byId: by.userId, userId: id, private: isPrivate, createdAt: now, endsAt: new Date(now.getTime() + LOOK_MINUTES * 60_000) }, select: { id: true } });
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: isPrivate ? 'member.look_private' : 'member.look', entityType: 'user', entityId: id, details: { reason } });
    });
    // His other tabs change with this one: the login of a browser is one.
    this.live.tell(by.userId, 'session');
    return token;
  }

  /** The member this browser looks at, or null: over, somebody else's, the right was taken away, the account closed. */
  async memberOf(token: string, by: AuthMember): Promise<AuthMember | null> {
    const may = by.role === 'SUPER_ADMIN' || (by.role === 'STAFF' && by.rights.includes('members.view') && by.rights.includes('members.view_as'));
    if (!may || by.status !== 'ACTIVE') return null;
    const found = await this.database.run(SYSTEM, async (db) => {
      const look = await db.memberLook.findFirst({
        where: { tokenHash: this.hash(token), sessionId: by.sessionId, byId: by.userId, endedAt: null, endsAt: { gt: new Date() }, user: { isTest: by.test !== null, status: { not: 'CLOSED' } } },
        select: { id: true, endsAt: true, private: true, user: { select: { id: true, role: true, status: true, fullName: true, email: true, rowsPerPage: true, demoEndsAt: true, demoStartedAt: true, suspendedUntil: true, createdAt: true } } },
      });
      return look && (!look.private || (by.role === 'SUPER_ADMIN' && (await privateOpen(db, look.user.id)))) && { look, account: await accountOf(db, look.user) };
    });
    if (!found) return null;
    const { look, account } = found;
    const { user } = look;
    return {
      sessionId: by.sessionId,
      userId: user.id,
      role: user.role,
      ...account,
      suspendedUntil: user.suspendedUntil,
      fullName: user.fullName,
      email: user.email,
      // The lock after 30 minutes and the 12 hours are those of his own login.
      sessionKind: 'admin',
      rowsPerPage: pageSizeFor(user.role, user.rowsPerPage),
      rights: [],
      test: by.test,
      look: { id: look.id, byId: by.userId, byRole: by.role, until: look.endsAt, private: look.private },
    };
  }

  async end(member: AuthMember): Promise<void> {
    const { look } = member;
    if (!look) return;
    await this.database.run({ kind: 'member', userId: look.byId, role: look.byRole }, async (db) => {
      const { count } = await db.memberLook.updateMany({ where: { id: look.id, endedAt: null }, data: { endedAt: new Date() } });
      if (count > 0) await writeAudit(db, { actorUserId: look.byId, actorRole: look.byRole, action: 'member.look_end', entityType: 'user', entityId: member.userId });
    });
    this.live.tell(look.byId, 'session');
  }

  private hash(token: string): string {
    return keyedHash(this.config.hashSecret, 'look', token);
  }
}

/** The switch is on, and this is one of the brokers Super Admin chose. */
async function privateOpen(db: Db, id: string): Promise<boolean> {
  const [row] = await db.$queryRaw<{ open: boolean }[]>`SELECT app_private_open(${id}::uuid) AS open`;
  return row?.open === true;
}
