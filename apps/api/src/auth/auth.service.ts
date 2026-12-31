import { writeAudit } from '../audit/audit.js';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { pageSizeFor } from '@aangan/validation';
import { keyedHash, randomToken } from '../common/crypto.js';
import { normalizeEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import type { AccountRole, AccountStatus, DeviceKind } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { OtpService } from '../otp/otp.service.js';
import { AuthError } from './auth.errors.js';
import { DeviceLimitService } from './device-limit.service.js';
import { devicesToLogOut } from './device-lock.js';
import { lockUrl, openLockLink } from './lock-link.js';
import { newTotpSecret } from './totp.js';
import { openTwoFactorTicket, sealTwoFactorTicket } from './two-factor-ticket.js';
import { TwoFactorService } from './two-factor.service.js';
import { LoginMethodService } from './login-method.service.js';
import { LoginSessionSettingService } from './login-session.service.js';
import type { DemoInfo } from './account-state.js';
import { accountOf, type TeamPlace, type PlanPlace } from './company-team.js';
import { HoldsService } from './holds.service.js';
import { isLocked, SESSION_RULES, sessionEnd, sessionKind, shouldTouch, type SessionKind } from './session.rules.js';

/** The logged-in member, as every protected route sees it. */
export interface AuthMember {
  sessionId: string;
  userId: string;
  role: AccountRole;
  status: AccountStatus;
  fullName: string;
  /** The member's own email, shown in the profile menu. */
  email: string;
  sessionKind: SessionKind;
  /** Running demo (days left of total), or null. `status` is already DEMO_EXPIRED when the demo end has passed. */
  demo: DemoInfo | null;
  /** Suspended for some days: when it opens by itself (null = no end, or not suspended). */
  suspendedUntil: Date | null;
  /** Records on one page of a list, as the member chose (V5-35). */
  rowsPerPage: number;
  /** What a staff member may do (his staff role); always empty for everybody else. */
  rights: string[];
  /** Of the team of a builder's company (Phase 6.4); null for everybody else, also for the owner. */
  team: TeamPlace | null;
  /** Whose company that is: what is switched off for him is off for his team too. Never leaves the server. */
  companyOwnerId?: string;
  /** The plan that runs now (Phase 11.1), in a team that of the company; null = none: a demo, active without one, the free plan of a customer. Never leaves the server. */
  plan?: PlanPlace | null;
  /** "Switch panel": this is a test account, and the Super Admin login it hangs on. Null = a real member. */
  test: { adminId: string; adminSessionId: string } | null;
  /** The account "Aangan" (Phase 10.9): its own real properties, opened by this Super Admin login. */
  house?: { adminId: string; adminSessionId: string };
  /** "View as user" (Phase 9.6): somebody of the staff looks at this member's screens. Then `sessionId` is his. */
  look?: { id: string; byId: string; byRole: AccountRole; until: Date; private: boolean };
  /** Aangan works on something of this member (Phase 9.7): then the database is asked as the one who works, never as the member. */
  helper?: { by: AuthMember; reason: string | null };
}

/** What a session cookie stands for: a member, or a Super Admin / staff login that is locked after 30 minutes without use. */
type SessionLook = { member: AuthMember; renewedMaxAge?: number; locked: boolean };

export interface LoginResult {
  member: AuthMember;
  sessionToken: string;
  deviceToken: string;
  /** Cookie life in seconds; undefined = ends when the browser / app closes. */
  cookieMaxAge: number | undefined;
  /** Only when this login set 2FA up: the new backup codes, to show once. */
  backupCodes?: string[];
}

/** The login is half done: the member must now pass the authenticator step (sealed ticket goes into a cookie). */
export interface TwoFactorPending {
  twoFactor: { step: 'verify' | 'setup'; ticket: string };
}

export function isTwoFactorPending(result: LoginResult | TwoFactorPending): result is TwoFactorPending {
  return 'twoFactor' in result;
}

export interface DeviceInfo {
  /** Device id from this browser's cookie, if it has one. */
  token: string | undefined;
  kind: DeviceKind;
  label: string;
}

const SYSTEM = (reason: string): DbActor => ({ kind: 'system', reason });

export const LOGIN_USER = {
  id: true,
  role: true,
  status: true,
  fullName: true,
  email: true,
  demoEndsAt: true,
  demoStartedAt: true,
  suspendedUntil: true,
  createdAt: true,
  emailVerifiedAt: true,
  twoFactorEnabledAt: true,
  googleSubjectHash: true,
  rowsPerPage: true,
  isTest: true,
  isHouse: true,
  staffRole: { select: { rights: true } },
} as const;
export interface LoginUser {
  id: string;
  role: AccountRole;
  status: AccountStatus;
  fullName: string;
  email: string;
  demoEndsAt: Date | null;
  demoStartedAt: Date | null;
  suspendedUntil: Date | null;
  createdAt: Date;
  rowsPerPage: number | null;
  emailVerifiedAt: Date | null;
  twoFactorEnabledAt: Date | null;
  googleSubjectHash: string | null;
  isTest: boolean;
  isHouse: boolean;
  staffRole?: { rights: string[] } | null;
}

/**
 * Login with Email OTP or Google (V3-2, V4-10) and the login session (owner rule 15 Dec, V5 point 26).
 * No passwords. Only keyed hashes of the session and device tokens are stored; the tokens live in httpOnly cookies.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly otp: OtpService,
    private readonly deviceLimits: DeviceLimitService,
    private readonly sessionSetting: LoginSessionSettingService,
    private readonly loginMethod: LoginMethodService,
    private readonly twoFactor: TwoFactorService,
    private readonly messaging: MessagingService,
    private readonly live: LiveEvents,
    private readonly holds: HoldsService,
  ) {}

  async loginWithEmail(input: {
    email: string;
    code: string;
    rememberMe: boolean;
    device: DeviceInfo;
    /** Session token already in this browser (replaced by the new login). */
    previousSessionToken: string | undefined;
  }): Promise<LoginResult | TwoFactorPending> {
    // 1. The code (wrong code limits and lockout live in the OTP service).
    const { proof } = await this.otp.verifyEmail({ email: input.email, purpose: 'LOGIN', code: input.code });
    if (!(await this.otp.useProof({ proof, email: input.email, purpose: 'LOGIN' }))) {
      throw new AuthError('OTP_EXPIRED', HttpStatus.BAD_REQUEST);
    }

    // 2. The account. Asked only after the email is proven, so nobody can test which emails have an account.
    const user = await this.database.run(SYSTEM('login lookup'), (db) =>
      db.user.findUnique({ where: { emailNormalized: normalizeEmail(input.email) }, select: LOGIN_USER }),
    );
    if (!user) throw new AuthError('ACCOUNT_NOT_FOUND', HttpStatus.NOT_FOUND);
    return this.startSession(user, 'email_otp', input);
  }

  /**
   * Login with Google (V3-2, V4-10; Phase 1.6). The Google answer was already checked (GoogleOAuthService): a verified
   * email and Google's stable account id ("sub"). The account is found by that id first (a member whose Gmail address
   * changed still gets in), else by the email; the first Google login links the id to the account.
   */
  async loginWithGoogle(input: {
    subject: string;
    email: string;
    rememberMe: boolean;
    device: DeviceInfo;
    previousSessionToken: string | undefined;
  }): Promise<LoginResult | TwoFactorPending> {
    const subjectHash = keyedHash(this.config.hashSecret, 'google-sub', input.subject);
    const user = await this.database.run(SYSTEM('google login lookup'), async (db) => {
      const bySubject = await db.user.findUnique({ where: { googleSubjectHash: subjectHash }, select: LOGIN_USER });
      return bySubject ?? db.user.findUnique({ where: { emailNormalized: normalizeEmail(input.email) }, select: LOGIN_USER });
    });
    if (!user) throw new AuthError('ACCOUNT_NOT_FOUND', HttpStatus.NOT_FOUND);
    // The email's account is already linked to ANOTHER Google account (e.g. that Google account was deleted and made
    // again): never switch it silently; the member logs in with the email code.
    if (user.googleSubjectHash && user.googleSubjectHash !== subjectHash) {
      throw new AuthError('GOOGLE_ACCOUNT_MISMATCH', HttpStatus.FORBIDDEN);
    }
    return this.startSession(user, 'google', { ...input, linkGoogle: user.googleSubjectHash ? undefined : subjectHash });
  }

  /** Account checks, then device + session (same rules for every login way, and right after registration). */
  async startSession(
    user: LoginUser,
    method: 'email_otp' | 'google' | 'register',
    input: { rememberMe: boolean; device: DeviceInfo; previousSessionToken: string | undefined; linkGoogle?: string },
    twoFactorVerified: 'app' | 'backup' | false = false,
  ): Promise<LoginResult | TwoFactorPending> {
    // A test account and the one of Aangan are opened only by Super Admin (test-panel.service.ts): for a login they do not exist.
    if (user.isTest || user.isHouse) throw new AuthError('ACCOUNT_NOT_FOUND', HttpStatus.NOT_FOUND);
    if (user.status === 'CLOSED') throw new AuthError('ACCOUNT_CLOSED', HttpStatus.FORBIDDEN);
    // "Login method" = phone only (V5-27): members use the phone; Super Admin and staff can always log in.
    const staff = user.role === 'SUPER_ADMIN' || user.role === 'STAFF';
    if (!staff && !(await this.loginMethod.options()).email) {
      throw new AuthError('LOGIN_METHOD_OFF', HttpStatus.FORBIDDEN);
    }
    // 2FA (V4-10, V5-23): Super Admin and staff always; members when their role's switch is on, or they chose it.
    // The login stops here until the authenticator code is right (completeTwoFactor).
    if (!twoFactorVerified && (await this.twoFactor.required(user.role, user.twoFactorEnabledAt))) {
      const step = user.twoFactorEnabledAt ? 'verify' : 'setup';
      return {
        twoFactor: {
          step,
          ticket: sealTwoFactorTicket(this.config.hashSecret, {
            userId: user.id,
            method,
            rememberMe: input.rememberMe,
            device: input.device,
            previousSessionToken: input.previousSessionToken,
            linkGoogle: input.linkGoogle,
            step,
            secret: step === 'setup' ? newTotpSecret() : undefined,
          }),
        },
      };
    }

    // 3. Device + session, as the member (row-level security: own rows only).
    const kind = sessionKind(user.role, input.rememberMe);
    const { rememberDays } = await this.sessionSetting.current();
    const deviceLimit = await this.deviceLimits.of(user.role);
    const deviceToken = input.device.token ?? randomToken();
    const sessionToken = randomToken();
    const now = new Date();
    const actor: DbActor = { kind: 'member', userId: user.id, role: user.role };

    const { sessionId, loggedOut, device: loggedIn } = await this.database.run(actor, async (db) => {
      const device = await db.device.upsert({
        where: { userId_fingerprintHash: { userId: user.id, fingerprintHash: this.deviceHash(deviceToken) } },
        create: {
          userId: user.id,
          kind: input.device.kind,
          fingerprintHash: this.deviceHash(deviceToken),
          label: input.device.label,
        },
        update: { lastSeenAt: now, label: input.device.label },
        select: { id: true, kind: true },
      });
      if (input.previousSessionToken) {
        await db.session.updateMany({
          where: { tokenHash: this.sessionHash(input.previousSessionToken), userId: user.id, revokedAt: null },
          data: { revokedAt: now, revokeReason: 'replaced' },
        });
      }
      // Device lock (V5-23): this login takes a place; devices over the limit are logged out (longest unused first).
      const others = await db.session.findMany({
        where: { userId: user.id, revokedAt: null, expiresAt: { gt: now }, deviceId: { not: device.id } },
        select: { deviceId: true, lastSeenAt: true, device: { select: { kind: true } } },
      });
      const byDevice = new Map<string, { id: string; kind: DeviceKind; lastUsedAt: Date }>();
      for (const o of others) {
        const known = byDevice.get(o.deviceId);
        if (!known || o.lastSeenAt > known.lastUsedAt) byDevice.set(o.deviceId, { id: o.deviceId, kind: o.device.kind, lastUsedAt: o.lastSeenAt });
      }
      const out = devicesToLogOut(user.role, deviceLimit, device.kind, [...byDevice.values()]);
      if (out.length > 0) {
        await db.session.updateMany({
          where: { userId: user.id, revokedAt: null, deviceId: { in: out.map((d) => d.id) } },
          data: { revokedAt: now, revokeReason: 'new_device' },
        });
      }
      const session = await db.session.create({
        data: {
          userId: user.id,
          // A backup code opens the login only; a big change still asks for the authenticator (requireFresh).
          twoFactorVerifiedAt: twoFactorVerified === 'app' ? now : null,
          deviceId: device.id,
          tokenHash: this.sessionHash(sessionToken),
          rememberMe: kind === 'remembered',
          createdAt: now,
          lastSeenAt: now,
          expiresAt: sessionEnd(kind, now, now, rememberDays),
        },
        select: { id: true },
      });
      // The member just proved this email (code, or Google's verified email); the first Google login links the id.
      if (!user.emailVerifiedAt || input.linkGoogle) {
        await db.user.update({
          where: { id: user.id },
          data: {
            ...(user.emailVerifiedAt ? {} : { emailVerifiedAt: now }),
            ...(input.linkGoogle ? { googleSubjectHash: input.linkGoogle } : {}),
          },
        });
      }
      await writeAudit(db, {
          actorUserId: user.id,
          actorRole: user.role,
          action: 'auth.login',
          entityType: 'session',
          entityId: session.id,
          details: {
            method,
            sessionKind: kind,
            deviceKind: device.kind,
            ...(twoFactorVerified ? { twoFactor: true } : {}),
            ...(twoFactorVerified === 'backup' ? { byBackup: true } : {}),
            ...(out.length > 0 ? { devicesLoggedOut: out.length } : {}),
            ...(input.linkGoogle ? { googleLinked: true } : {}),
          },
        });
      return { sessionId: session.id, loggedOut: out.length > 0, device };
    });
    const account = await this.database.run(SYSTEM('session lookup'), (db) => accountOf(db, user));
    if (loggedOut) {
      // Device lock (V5-23): the device that was logged out leaves the panel at once (live sync).
      this.live.tell(user.id, 'session');
      await this.sendNewDeviceNotice(user, loggedIn.kind, input.device.label);
    }

    return {
      member: {
        sessionId,
        userId: user.id,
        role: user.role,
        ...account,
        suspendedUntil: user.suspendedUntil,
        fullName: user.fullName,
        email: user.email,
        sessionKind: kind,
        rowsPerPage: pageSizeFor(user.role, user.rowsPerPage),
        rights: user.staffRole?.rights ?? [],
        test: null,
      },
      sessionToken,
      deviceToken,
      cookieMaxAge: kind === 'remembered' ? rememberDays * 24 * 60 * 60 : undefined,
    };
  }

  /**
   * Authenticator step of a login (V4-10, V5-23). The ticket (cookie) says who is logging in and how; the code is
   * checked (and, in `setup`, the new secret is saved), then the session starts like any other login.
   */
  async completeTwoFactor(sealedTicket: string | undefined, code: string): Promise<LoginResult> {
    const ticket = openTwoFactorTicket(this.config.hashSecret, sealedTicket);
    if (!ticket) throw new AuthError('TWO_FACTOR_EXPIRED', HttpStatus.BAD_REQUEST);
    const user = await this.database.run(SYSTEM('two-factor login lookup'), (db) =>
      db.user.findUnique({ where: { id: ticket.userId }, select: LOGIN_USER }),
    );
    if (!user) throw new AuthError('TWO_FACTOR_EXPIRED', HttpStatus.BAD_REQUEST);
    // A ticket made for "setup" never overwrites an authenticator that exists by now.
    const setupSecret = ticket.step === 'setup' && !user.twoFactorEnabledAt ? ticket.secret : undefined;
    // A backup code has a place only where an authenticator exists; at setup it is simply a wrong code.
    const backupCodes = setupSecret ? await this.twoFactor.enable(user.id, code, setupSecret, null) : undefined;
    const by = backupCodes ? 'app' : await this.twoFactor.check(user.id, code, true);
    const result = await this.startSession(
      user,
      ticket.method,
      { rememberMe: ticket.rememberMe, device: ticket.device, previousSessionToken: ticket.previousSessionToken, linkGoogle: ticket.linkGoogle },
      by,
    );
    if (isTwoFactorPending(result)) throw new AuthError('TWO_FACTOR_EXPIRED', HttpStatus.BAD_REQUEST);
    return { ...result, backupCodes };
  }

  /** What the authenticator screen needs: the step, and for "setup" the new key + QR. Null = no valid ticket. */
  async twoFactorScreen(sealedTicket: string | undefined): Promise<{ step: 'verify' | 'setup'; secret?: string; qrSvg?: string } | null> {
    const ticket = openTwoFactorTicket(this.config.hashSecret, sealedTicket);
    if (!ticket) return null;
    if (ticket.step === 'verify' || !ticket.secret) return { step: 'verify' };
    const user = await this.database.run(SYSTEM('two-factor screen'), (db) =>
      db.user.findUnique({ where: { id: ticket.userId }, select: { email: true, twoFactorEnabledAt: true } }),
    );
    if (!user) return null;
    if (user.twoFactorEnabledAt) return { step: 'verify' };
    return { step: 'setup', secret: ticket.secret, qrSvg: (await this.twoFactor.newSecret(user.email, ticket.secret)).qrSvg };
  }

  /**
   * "Aap nahi the?" (device lock, V5-23): the link in the email locks the account at once (status SUSPENDED, every
   * session ends) and tells Super Admin (audit entry + review flag). Works once; again = nothing more happens.
   */
  async lockAccount(token: string): Promise<void> {
    const link = openLockLink(this.config.hashSecret, token);
    if (!link) throw new AuthError('LOCK_LINK_INVALID', HttpStatus.BAD_REQUEST);
    const { userId, via } = link;
    const now = new Date();
    await this.database.run(SYSTEM('device lock link'), async (db) => {
      const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true, status: true, statusBeforeHold: true, suspendedUntil: true, reviewFlags: true } });
      if (!user) throw new AuthError('LOCK_LINK_INVALID', HttpStatus.BAD_REQUEST);
      if (user.status === 'CLOSED' || user.status === 'BLOCKED') return;
      // Suspended for some days: from now on it does not open by itself, Super Admin has to look at it first.
      if (user.status === 'SUSPENDED' && !user.suspendedUntil) return;
      await db.user.update({
        where: { id: userId },
        data: { status: 'SUSPENDED', suspendedUntil: null, statusBeforeHold: user.status === 'SUSPENDED' ? user.statusBeforeHold : user.status, reviewFlags: user.reviewFlags.includes('LOCKED_BY_MEMBER') ? user.reviewFlags : [...user.reviewFlags, 'LOCKED_BY_MEMBER'] },
      });
      await db.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now, revokeReason: 'locked_by_member' } });
      await writeAudit(db, { actorUserId: userId, actorRole: user.role, action: 'security.account_locked', entityType: 'user', entityId: userId, details: { via, alert: 'super_admin' } });
    });
    // Every open screen of this account leaves at once (live sync).
    this.live.tell(userId, 'session');
  }

  /**
   * The member's own address gets the notice (the old device's person sees it). A failing email never stops the login.
   */
  private async sendNewDeviceNotice(user: LoginUser, kind: DeviceKind, label: string): Promise<void> {
    const url = lockUrl(this.config, user.id, 'device_lock_link');
    try {
      await this.messaging.sendNewDeviceNotice(user.email, kind, label, url);
    } catch {
      this.logger.warn('New-device email could not be sent');
    }
  }

  /**
   * The member behind a session cookie, or null (unknown, ended, logged out, closed account).
   * A used sliding session gets a new end (Remember me: `rememberDays` again); `renewed` then holds the new cookie life so
   * the cookie slides too. Super Admin / staff: use keeps the lock away; a locked one is never touched here (only `unlock`).
   */
  async fromSessionToken(token: string, touch = true, looked = false): Promise<SessionLook | null> {
    const now = new Date();
    const found = await this.database.run(SYSTEM('session lookup'), async (db) => {
      const session = await db.session.findUnique({
        where: { tokenHash: this.sessionHash(token) },
        select: {
          id: true,
          rememberMe: true,
          createdAt: true,
          lastSeenAt: true,
          expiresAt: true,
          revokedAt: true,
          parentSessionId: true,
          user: { select: { id: true, role: true, status: true, fullName: true, email: true, demoEndsAt: true, demoStartedAt: true, suspendedUntil: true, createdAt: true, rowsPerPage: true, staffRole: { select: { rights: true } } } },
        },
      });
      return session && { session, account: await accountOf(db, session.user) };
    });
    const session = found?.session;
    if (!session || session.revokedAt || session.expiresAt <= now || session.user.status === 'CLOSED') return null;
    // A test session is worth nothing by itself (test-panel.service.ts).
    if (session.parentSessionId) return null;

    const { user } = session;
    // The days of the suspension are over: the account opens now, not at the server's next minute.
    if (!looked && user.status === 'SUSPENDED' && user.suspendedUntil && user.suspendedUntil <= now) {
      await this.holds.openDue();
      return this.fromSessionToken(token, touch, true);
    }
    const kind = sessionKind(user.role, session.rememberMe);
    const member: AuthMember = {
      sessionId: session.id,
      userId: user.id,
      role: user.role,
      ...found.account,
      suspendedUntil: user.suspendedUntil,
      fullName: user.fullName,
      email: user.email,
      sessionKind: kind,
      rowsPerPage: pageSizeFor(user.role, user.rowsPerPage),
      rights: user.staffRole?.rights ?? [],
      test: null,
    };
    if (isLocked(kind, session.lastSeenAt, now)) return { member, locked: true };
    // touch = false: the live line (live.controller.ts) is not "use"; the 30 minutes until the lock go on.
    if (!touch || !shouldTouch(kind, session.lastSeenAt, now)) return { member, locked: false };

    const { rememberDays } = await this.sessionSetting.current();
    await this.database.run({ kind: 'member', userId: user.id, role: user.role }, (db) =>
      db.session.update({
        where: { id: session.id },
        data: { lastSeenAt: now, expiresAt: sessionEnd(kind, session.createdAt, now, rememberDays) },
      }),
    );
    return { member, locked: false, renewedMaxAge: kind === 'remembered' ? rememberDays * 24 * 60 * 60 : undefined };
  }

  /**
   * Lock screen of Super Admin / staff (owner, 25/12/2026): only the 6-digit authenticator code opens it, no backup code.
   * Every try takes one of 5 places first, so many at once cannot guess more; the 5th wrong one ends the login.
   */
  async unlock(member: AuthMember, code: string): Promise<void> {
    const actor: DbActor = { kind: 'member', userId: member.userId, role: member.role };
    const tries = await this.database.run(actor, async (db) => {
      const [row] = await db.session.updateManyAndReturn({
        where: { id: member.sessionId, revokedAt: null, unlockFailures: { lt: SESSION_RULES.unlockTries } },
        data: { unlockFailures: { increment: 1 } },
        select: { unlockFailures: true },
      });
      return row?.unlockFailures ?? SESSION_RULES.unlockTries + 1;
    });
    if (tries > SESSION_RULES.unlockTries) throw new AuthError('UNLOCK_ENDED', HttpStatus.UNAUTHORIZED);
    try {
      await this.twoFactor.check(member.userId, code);
    } catch (e) {
      const wrong = e instanceof AuthError && e.code === 'TWO_FACTOR_WRONG';
      // TWO_FACTOR_LOCKED: too many wrong codes for this account anywhere; the lock screen has nothing left to ask.
      if (!wrong && !(e instanceof AuthError && e.code === 'TWO_FACTOR_LOCKED')) throw e;
      const attemptsLeft = wrong ? SESSION_RULES.unlockTries - tries : 0;
      if (attemptsLeft > 0) throw new AuthError('TWO_FACTOR_WRONG', HttpStatus.BAD_REQUEST, { attemptsLeft });
      await this.database.run(actor, async (db) => {
        const { count } = await db.session.updateMany({ where: { id: member.sessionId, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'unlock_failed' } });
        if (count > 0) await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'auth.unlock_failed', entityType: 'session', entityId: member.sessionId });
      });
      this.live.tell(member.userId, 'session');
      throw new AuthError('UNLOCK_ENDED', HttpStatus.UNAUTHORIZED);
    }
    const now = new Date();
    await this.database.run(actor, async (db) => {
      const { count } = await db.session.updateMany({ where: { id: member.sessionId, revokedAt: null }, data: { lastSeenAt: now, twoFactorVerifiedAt: now, unlockFailures: 0 } });
      if (count === 0) throw new AuthError('UNLOCK_ENDED', HttpStatus.UNAUTHORIZED);
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'auth.unlock', entityType: 'session', entityId: member.sessionId });
    });
    // His other tabs open too.
    this.live.tell(member.userId, 'session');
  }

  /** Is this session still running (not ended, not expired, account not closed)? For the live line. */
  async isSessionLive(sessionId: string): Promise<boolean> {
    const session = await this.database.run(SYSTEM('live line check'), (db) =>
      db.session.findUnique({
        where: { id: sessionId },
        select: { revokedAt: true, expiresAt: true, user: { select: { status: true } }, parent: { select: { revokedAt: true } } },
      }),
    );
    return Boolean(session && !session.revokedAt && !session.parent?.revokedAt && session.expiresAt > new Date() && session.user.status !== 'CLOSED');
  }

  /** While testing, "Log out" ends the Super Admin's own login, and the test session with it. */
  async logout(who: AuthMember): Promise<void> {
    const by = who.test ?? who.house;
    const member = by ? { userId: by.adminId, role: 'SUPER_ADMIN' as const, sessionId: by.adminSessionId } : who;
    await this.database.run({ kind: 'member', userId: member.userId, role: member.role }, async (db) => {
      await db.session.updateMany({
        where: { id: member.sessionId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'logout' },
      });
      await writeAudit(db, {
          actorUserId: member.userId,
          actorRole: member.role,
          action: 'auth.logout',
          entityType: 'session',
          entityId: member.sessionId,
        });
    });
  }

  private sessionHash(token: string): string {
    return keyedHash(this.config.hashSecret, 'session', token);
  }

  private deviceHash(token: string): string {
    return keyedHash(this.config.hashSecret, 'device', token);
  }
}
