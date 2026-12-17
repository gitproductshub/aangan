import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { keyedHash, randomToken } from '../common/crypto.js';
import { normalizeEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import type { AccountRole, AccountStatus, DeviceKind } from '../generated/prisma/client.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { OtpService } from '../otp/otp.service.js';
import { AuthError } from './auth.errors.js';
import { devicesToLogOut } from './device-lock.js';
import { openLockLink, sealLockLink } from './lock-link.js';
import { newTotpSecret } from './totp.js';
import { openTwoFactorTicket, sealTwoFactorTicket } from './two-factor-ticket.js';
import { TwoFactorService } from './two-factor.service.js';
import { LoginMethodService } from './login-method.service.js';
import { LoginSessionSettingService } from './login-session.service.js';
import { accountView, type DemoInfo } from './account-state.js';
import { sessionEnd, sessionKind, shouldTouch, type SessionKind } from './session.rules.js';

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
}

export interface LoginResult {
  member: AuthMember;
  sessionToken: string;
  deviceToken: string;
  /** Cookie life in seconds; undefined = ends when the browser / app closes. */
  cookieMaxAge: number | undefined;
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
  createdAt: true,
  emailVerifiedAt: true,
  twoFactorEnabledAt: true,
  googleSubjectHash: true,
} as const;
export interface LoginUser {
  id: string;
  role: AccountRole;
  status: AccountStatus;
  fullName: string;
  email: string;
  demoEndsAt: Date | null;
  createdAt: Date;
  emailVerifiedAt: Date | null;
  twoFactorEnabledAt: Date | null;
  googleSubjectHash: string | null;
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
    private readonly sessionSetting: LoginSessionSettingService,
    private readonly loginMethod: LoginMethodService,
    private readonly twoFactor: TwoFactorService,
    private readonly messaging: MessagingService,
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
    twoFactorVerified = false,
  ): Promise<LoginResult | TwoFactorPending> {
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
      const out = devicesToLogOut(user.role, device.kind, [...byDevice.values()]);
      if (out.length > 0) {
        await db.session.updateMany({
          where: { userId: user.id, revokedAt: null, deviceId: { in: out.map((d) => d.id) } },
          data: { revokedAt: now, revokeReason: 'new_device' },
        });
      }
      const session = await db.session.create({
        data: {
          userId: user.id,
          twoFactorVerifiedAt: twoFactorVerified ? now : null,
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
      // createMany: no RETURNING, so a member may add an audit row it is not allowed to read back.
      await db.auditLog.createMany({
        data: {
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
            ...(out.length > 0 ? { devicesLoggedOut: out.length } : {}),
            ...(input.linkGoogle ? { googleLinked: true } : {}),
          },
        },
      });
      return { sessionId: session.id, loggedOut: out.length > 0, device };
    });
    if (loggedOut) await this.sendNewDeviceNotice(user, loggedIn.kind, input.device.label);

    return {
      member: {
        sessionId,
        userId: user.id,
        role: user.role,
        ...accountView(user.status, user.demoEndsAt, user.createdAt),
        fullName: user.fullName,
        email: user.email,
        sessionKind: kind,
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
    await this.twoFactor.check(user.id, code, setupSecret);
    const result = await this.startSession(
      user,
      ticket.method,
      { rememberMe: ticket.rememberMe, device: ticket.device, previousSessionToken: ticket.previousSessionToken, linkGoogle: ticket.linkGoogle },
      true,
    );
    if (isTwoFactorPending(result)) throw new AuthError('TWO_FACTOR_EXPIRED', HttpStatus.BAD_REQUEST);
    return result;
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
    const userId = openLockLink(this.config.hashSecret, token);
    if (!userId) throw new AuthError('LOCK_LINK_INVALID', HttpStatus.BAD_REQUEST);
    const now = new Date();
    await this.database.run(SYSTEM('device lock link'), async (db) => {
      const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true, status: true, reviewFlags: true } });
      if (!user) throw new AuthError('LOCK_LINK_INVALID', HttpStatus.BAD_REQUEST);
      if (user.status === 'CLOSED' || user.status === 'BLOCKED' || user.status === 'SUSPENDED') return;
      await db.user.update({
        where: { id: userId },
        data: { status: 'SUSPENDED', reviewFlags: user.reviewFlags.includes('LOCKED_BY_MEMBER') ? user.reviewFlags : [...user.reviewFlags, 'LOCKED_BY_MEMBER'] },
      });
      await db.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now, revokeReason: 'locked_by_member' } });
      await db.auditLog.createMany({
        data: { actorUserId: userId, actorRole: user.role, action: 'security.account_locked', entityType: 'user', entityId: userId, details: { via: 'device_lock_link', alert: 'super_admin' } },
      });
    });
  }

  /**
   * The member's own address gets the notice (the old device's person sees it). A failing email never stops the login.
   */
  private async sendNewDeviceNotice(user: LoginUser, kind: DeviceKind, label: string): Promise<void> {
    // The website's address. CORS_ORIGINS is normally empty (the website forwards /api/v1 on its own address), so the
    // Google redirect address (<website>/api/v1/auth/google/callback, required on staging / live) names it.
    const google = this.config.google?.redirectUri;
    const origin = this.config.corsOrigins[0] ?? (google ? new URL(google).origin : 'http://localhost:3000');
    const url = `${origin}/lock?t=${sealLockLink(this.config.hashSecret, user.id)}`;
    try {
      await this.messaging.sendNewDeviceNotice(user.email, kind, label, url);
    } catch {
      this.logger.warn('New-device email could not be sent');
    }
  }

  /**
   * The member behind a session cookie, or null (unknown, ended, logged out, closed account).
   * A used sliding session gets a new end (Remember me: `rememberDays` again; admin: 30 minutes again);
   * `renewed` then holds the new cookie life so the cookie slides too.
   */
  async fromSessionToken(token: string): Promise<{ member: AuthMember; renewedMaxAge?: number } | null> {
    const now = new Date();
    const session = await this.database.run(SYSTEM('session lookup'), (db) =>
      db.session.findUnique({
        where: { tokenHash: this.sessionHash(token) },
        select: {
          id: true,
          rememberMe: true,
          createdAt: true,
          lastSeenAt: true,
          expiresAt: true,
          revokedAt: true,
          user: { select: { id: true, role: true, status: true, fullName: true, email: true, demoEndsAt: true, createdAt: true } },
        },
      }),
    );
    if (!session || session.revokedAt || session.expiresAt <= now || session.user.status === 'CLOSED') return null;

    const { user } = session;
    const kind = sessionKind(user.role, session.rememberMe);
    const member: AuthMember = {
      sessionId: session.id,
      userId: user.id,
      role: user.role,
      ...accountView(user.status, user.demoEndsAt, user.createdAt),
      fullName: user.fullName,
      email: user.email,
      sessionKind: kind,
    };
    if (!shouldTouch(kind, session.lastSeenAt, now)) return { member };

    const { rememberDays } = await this.sessionSetting.current();
    await this.database.run({ kind: 'member', userId: user.id, role: user.role }, (db) =>
      db.session.update({
        where: { id: session.id },
        data: { lastSeenAt: now, expiresAt: sessionEnd(kind, session.createdAt, now, rememberDays) },
      }),
    );
    return { member, renewedMaxAge: kind === 'remembered' ? rememberDays * 24 * 60 * 60 : undefined };
  }

  async logout(member: AuthMember): Promise<void> {
    await this.database.run({ kind: 'member', userId: member.userId, role: member.role }, async (db) => {
      await db.session.updateMany({
        where: { id: member.sessionId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'logout' },
      });
      // createMany: no RETURNING, so a member may add an audit row it is not allowed to read back.
      await db.auditLog.createMany({
        data: {
          actorUserId: member.userId,
          actorRole: member.role,
          action: 'auth.logout',
          entityType: 'session',
          entityId: member.sessionId,
        },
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
