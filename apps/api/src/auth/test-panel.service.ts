import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { pageSizeFor } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import { encryptText, keyedHash, randomToken } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { PolicyService } from '../policy/policy.service.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';
import { AuthError } from './auth.errors.js';
import { accountOf } from './company-team.js';
import type { AuthMember } from './auth.service.js';
import { TwoFactorService } from './two-factor.service.js';

/** The panels "Switch panel" can open; a panel that is built has several test accounts (made by migrations, never by the app). */
export const TEST_ROLES = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'STAFF'] as const satisfies readonly AccountRole[];
type TestRole = (typeof TEST_ROLES)[number];
export interface TestAccount {
  id: string;
  role: TestRole;
  /** "Test Customer 1" */
  name: string;
}
/** On until Super Admin switches it off (at the launch). */
export const SWITCH_PANEL_ON = true;

const SYSTEM: DbActor = { kind: 'system', reason: 'switch panel' };

/**
 * "Switch panel" (owner, 25/12/2026; Phase 2.9): Super Admin works as a marked test account. That is a session of its own, with
 * only that role's rights, tied to his own login: it is looked at only after his login was found good, and ends with it.
 * Only marked accounts: the database refuses such a session for a real member, and any other session for a test account.
 */
@Injectable()
export class TestPanelService {
  private readonly setting: SuperAdminSetting<boolean>;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly live: LiveEvents,
    private readonly policy: PolicyService,
  ) {
    this.setting = new SuperAdminSetting<boolean>(database, 'security.switch_panel', (stored) => (typeof stored === 'boolean' ? stored : null), 'test.switch.change');
  }

  async on(): Promise<boolean> {
    return (await this.setting.read()) ?? SWITCH_PANEL_ON;
  }

  /** Off = every running test session is over at once (`memberOf` asks the switch each time). */
  async change(admin: AuthMember, next: boolean, reason: string): Promise<void> {
    await this.setting.change({ userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason }, next, await this.on());
  }

  /** Everybody who can be opened, in the order of the panels. */
  async accounts(): Promise<TestAccount[]> {
    const rows = await this.database.run(SYSTEM, (db) => db.user.findMany({ where: { isTest: true }, orderBy: { fullName: 'asc' }, select: { id: true, role: true, fullName: true } }));
    return TEST_ROLES.flatMap((role) => rows.filter((r) => r.role === role).map((r) => ({ id: r.id, role, name: r.fullName })));
  }

  /** Opens this test account; gives the token for its cookie. */
  async open(admin: AuthMember, id: string): Promise<string> {
    // The route already lets in only a real Super Admin; asked once more where the session is made.
    if (admin.role !== 'SUPER_ADMIN' || admin.status !== 'ACTIVE' || admin.test) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
    if (!(await this.on())) throw new AuthError('TEST_OFF', HttpStatus.CONFLICT);
    await this.twoFactor.requireFresh(admin);
    await this.numbers();
    return this.enter(admin, { isTest: true, id });
  }

  /** "Aangan's own properties" (V4 point 9; Phase 10.9): the account that belongs to Aangan, in the same way. The switch of the test panels is not asked. */
  async openHouse(admin: AuthMember): Promise<string> {
    if (admin.role !== 'SUPER_ADMIN' || admin.status !== 'ACTIVE' || admin.test) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
    await this.twoFactor.requireFresh(admin);
    return this.enter(admin, { isHouse: true });
  }

  /** That account for its numbers on Super Admin's own page: only to read. */
  async house(admin: AuthMember): Promise<AuthMember> {
    const user = await this.database.run(SYSTEM, (db) => db.user.findFirstOrThrow({ where: { isHouse: true }, select: { id: true, role: true, status: true, fullName: true } }));
    return { ...admin, userId: user.id, role: user.role, status: user.status, fullName: user.fullName, email: '', rights: [], house: { adminId: admin.userId, adminSessionId: admin.sessionId } };
  }

  private async enter(admin: AuthMember, which: { isTest: true; id: string } | { isHouse: true }): Promise<string> {
    const house = 'isHouse' in which;
    const token = randomToken();
    const now = new Date();
    const { version } = await this.policy.live();
    await this.database.run(SYSTEM, async (db) => {
      const own = await db.session.findUniqueOrThrow({ where: { id: admin.sessionId }, select: { expiresAt: true, device: { select: { kind: true, label: true, fingerprintHash: true } } } });
      const test = await db.user.findFirst({ where: which, select: { id: true, role: true } });
      if (!test) throw new AuthError('NOT_ALLOWED', HttpStatus.NOT_FOUND);
      // A device of its own: the checks against a second free demo compare devices, and must not find the Super Admin's.
      const fingerprintHash = keyedHash(this.config.hashSecret, house ? 'house-device' : 'test-device', own.device.fingerprintHash);
      const device = await db.device.upsert({
        where: { userId_fingerprintHash: { userId: test.id, fingerprintHash } },
        create: { userId: test.id, kind: own.device.kind, label: own.device.label, fingerprintHash },
        update: { lastSeenAt: now },
        select: { id: true },
      });
      // The first time, as a registration would leave it. After a new version it is asked to agree again, like every member.
      // Aangan agrees to its own terms by itself.
      if ((await db.consent.count({ where: { userId: test.id, ...(house && { version }) } })) === 0) {
        await db.consent.createMany({ data: (['TERMS', 'PRIVACY'] as const).map((document) => ({ userId: test.id, document, version, acceptedAt: now })) });
      }
      await db.session.updateMany({ where: { parentSessionId: admin.sessionId, revokedAt: null }, data: { revokedAt: now, revokeReason: 'replaced' } });
      await db.session.create({
        data: { userId: test.id, deviceId: device.id, parentSessionId: admin.sessionId, tokenHash: this.hash(token), rememberMe: false, createdAt: now, lastSeenAt: now, expiresAt: own.expiresAt },
      });
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: house ? 'house.open' : 'test.open', entityType: 'user', entityId: test.id, details: house ? {} : { role: test.role } });
    });
    // His other tabs change with this one: the login of a browser is one.
    this.live.tell(admin.userId, 'session');
    return token;
  }

  /**
   * Call and WhatsApp can be tried too: each test account shows a number that nobody in India can have (a mobile number never starts with 0),
   * so no stranger is ever called. No hash of it is kept: it is not a login and is found by no search.
   */
  async numbers(): Promise<void> {
    await this.database.run(SYSTEM, async (db) => {
      const without = await db.user.findMany({ where: { isTest: true, phoneEncrypted: null }, select: { id: true } });
      for (const { id } of without) await db.user.update({ where: { id }, data: { phoneEncrypted: encryptText(this.config.hashSecret, 'phone', `+9100000000${id.slice(-2)}`) } });
    });
  }

  /** The test account (or that of Aangan) behind the cookie of this Super Admin, or null: ended, somebody else's, switched off. */
  async memberOf(token: string, admin: AuthMember): Promise<AuthMember | null> {
    if (admin.role !== 'SUPER_ADMIN' || admin.status !== 'ACTIVE') return null;
    const on = await this.on();
    const found = await this.database.run(SYSTEM, async (db) => {
      const session = await db.session.findFirst({
        where: { tokenHash: this.hash(token), parentSessionId: admin.sessionId, revokedAt: null, expiresAt: { gt: new Date() }, user: { OR: [{ isHouse: true }, ...(on ? [{ isTest: true }] : [])] } },
        select: { id: true, user: { select: { id: true, role: true, status: true, fullName: true, email: true, isHouse: true, rowsPerPage: true, demoEndsAt: true, demoStartedAt: true, createdAt: true, staffRole: { select: { rights: true } } } } },
      });
      return session && { session, account: await accountOf(db, session.user) };
    });
    if (!found) return null;
    const { session, account } = found;
    const { team, plan, companyOwnerId } = account;
    const { user } = session;
    const by = { adminId: admin.userId, adminSessionId: admin.sessionId };
    return {
      sessionId: session.id,
      userId: user.id,
      role: user.role,
      status: user.status,
      fullName: user.fullName,
      email: user.email,
      // The lock and the 12 hours are those of his own login.
      sessionKind: 'admin',
      demo: null,
      suspendedUntil: null,
      rowsPerPage: pageSizeFor(user.role, user.rowsPerPage),
      rights: user.staffRole?.rights ?? [],
      team,
      plan,
      ...(companyOwnerId && { companyOwnerId }),
      ...(user.isHouse ? { test: null, house: by } : { test: by }),
    };
  }

  /** "Back to Super Admin". */
  async end(member: AuthMember): Promise<void> {
    const test = member.test ?? member.house;
    if (!test) return;
    await this.database.run(SYSTEM, async (db) => {
      const { count } = await db.session.updateMany({ where: { id: member.sessionId, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'logout' } });
      if (count > 0) await writeAudit(db, { actorUserId: test.adminId, actorRole: 'SUPER_ADMIN', action: member.house ? 'house.close' : 'test.close', entityType: 'user', entityId: member.userId, details: member.house ? {} : { role: member.role } });
    });
    this.live.tell(test.adminId, 'session');
  }

  private hash(token: string): string {
    return keyedHash(this.config.hashSecret, 'session', token);
  }
}
