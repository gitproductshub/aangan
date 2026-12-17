import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { keyedHash, randomToken } from '../common/crypto.js';
import { normalizeEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import type { AccountRole, AccountStatus, DeviceKind } from '../generated/prisma/client.js';
import { OtpService } from '../otp/otp.service.js';
import { AuthError } from './auth.errors.js';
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
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly otp: OtpService,
    private readonly sessionSetting: LoginSessionSettingService,
    private readonly loginMethod: LoginMethodService,
  ) {}

  async loginWithEmail(input: {
    email: string;
    code: string;
    rememberMe: boolean;
    device: DeviceInfo;
    /** Session token already in this browser (replaced by the new login). */
    previousSessionToken: string | undefined;
  }): Promise<LoginResult> {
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
  }): Promise<LoginResult> {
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
  ): Promise<LoginResult> {
    if (user.status === 'CLOSED') throw new AuthError('ACCOUNT_CLOSED', HttpStatus.FORBIDDEN);
    // "Login method" = phone only (V5-27): members use the phone; Super Admin and staff can always log in.
    const staff = user.role === 'SUPER_ADMIN' || user.role === 'STAFF';
    if (!staff && !(await this.loginMethod.options()).email) {
      throw new AuthError('LOGIN_METHOD_OFF', HttpStatus.FORBIDDEN);
    }
    // Super Admin and staff always need 2FA, members who switched it on too (V4-10, V5-23). The 2FA step comes
    // in Phase 1.10; until then such an account cannot get a session at all.
    if (staff || user.twoFactorEnabledAt) {
      throw new AuthError('TWO_FACTOR_REQUIRED', HttpStatus.FORBIDDEN);
    }

    // 3. Device + session, as the member (row-level security: own rows only).
    const kind = sessionKind(user.role, input.rememberMe);
    const { rememberDays } = await this.sessionSetting.current();
    const deviceToken = input.device.token ?? randomToken();
    const sessionToken = randomToken();
    const now = new Date();
    const actor: DbActor = { kind: 'member', userId: user.id, role: user.role };

    const sessionId = await this.database.run(actor, async (db) => {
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
      const session = await db.session.create({
        data: {
          userId: user.id,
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
          details: { method, sessionKind: kind, deviceKind: device.kind, ...(input.linkGoogle ? { googleLinked: true } : {}) },
        },
      });
      return session.id;
    });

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
