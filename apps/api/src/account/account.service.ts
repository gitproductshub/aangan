import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { POLICY_VERSION } from '@aangan/validation';
import { AuthError } from '../auth/auth.errors.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, keyedHash } from '../common/crypto.js';
import { cleanEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { OtpService } from '../otp/otp.service.js';
import { openPendingSecret, sealPendingSecret } from '../auth/two-factor-ticket.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { newTotpSecret } from '../auth/totp.js';

export interface ProfileView {
  fullName: string;
  email: string;
  city: string | null;
  /** The +91 number with the middle hidden, e.g. "+91 98••••3210" (V5-24: never the full number on screen). */
  phoneMasked: string | null;
  dataRequestOpen: boolean;
  /** Two-step login (authenticator): on / off, and whether the member can switch it off (V5-23). */
  twoFactor: { enabled: boolean; forced: boolean };
}

export interface DeviceView {
  id: string;
  kind: 'PHONE' | 'COMPUTER';
  label: string;
  lastSeenAt: string;
  current: boolean;
}

const actorOf = (m: AuthMember): DbActor => ({ kind: 'member', userId: m.userId, role: m.role });

function maskPhone(phone: string): string {
  const digits = phone.replace(/^\+91/, '');
  return digits.length === 10 ? `+91 ${digits.slice(0, 2)}••••${digits.slice(6)}` : '+91 ••••';
}

/** Settings of the member's own account (Common p3-4): profile, devices, data request, consent, account delete. */
@Injectable()
export class AccountService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly otp: OtpService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  async profile(member: AuthMember): Promise<ProfileView> {
    return this.database.run(actorOf(member), async (db) => {
      const user = await db.user.findUniqueOrThrow({
        where: { id: member.userId },
        select: { fullName: true, email: true, city: true, phoneEncrypted: true, twoFactorEnabledAt: true },
      });
      const open = await db.accountRequest.count({
        where: { userId: member.userId, kind: 'DATA_EXPORT', status: 'OPEN' },
      });
      const phone = user.phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', user.phoneEncrypted) : null;
      return {
        fullName: user.fullName,
        email: user.email,
        city: user.city,
        phoneMasked: phone ? maskPhone(phone) : null,
        dataRequestOpen: open > 0,
        twoFactor: { enabled: user.twoFactorEnabledAt !== null, forced: await this.twoFactor.forced(member.role) },
      };
    });
  }

  /** Two-step login from Settings, step 1: a new key + QR to scan; `pending` comes back with the first code. */
  async twoFactorStart(member: AuthMember): Promise<{ secret: string; qrSvg: string; pending: string }> {
    const on = await this.database.run(actorOf(member), (db) =>
      db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { twoFactorEnabledAt: true } }),
    );
    if (on.twoFactorEnabledAt) throw new AuthError('TWO_FACTOR_ALREADY_ON', HttpStatus.CONFLICT);
    const secret = newTotpSecret();
    const { qrSvg } = await this.twoFactor.newSecret(member.email, secret);
    return { secret, qrSvg, pending: sealPendingSecret(this.config.hashSecret, member.userId, secret) };
  }

  /** Step 2: the first code from the app switches 2FA on. */
  async twoFactorEnable(member: AuthMember, pending: string, code: string): Promise<void> {
    const secret = openPendingSecret(this.config.hashSecret, pending, member.userId);
    if (!secret) throw new AuthError('TWO_FACTOR_EXPIRED', HttpStatus.BAD_REQUEST);
    await this.twoFactor.check(member.userId, code, secret);
    await this.database.run(actorOf(member), (db) => this.audit(db, member, 'account.two_factor_on', 'user', member.userId));
  }

  /** Switches 2FA off, with a right code. Not possible for Super Admin, staff, or a role Super Admin forces it on. */
  async twoFactorDisable(member: AuthMember, code: string): Promise<void> {
    if (await this.twoFactor.forced(member.role)) throw new AuthError('TWO_FACTOR_FORCED', HttpStatus.FORBIDDEN);
    await this.twoFactor.check(member.userId, code);
    await this.twoFactor.disable(member.userId);
    await this.database.run(actorOf(member), (db) => this.audit(db, member, 'account.two_factor_off', 'user', member.userId));
  }

  async updateProfile(member: AuthMember, input: { fullName: string; city: string }): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      await db.user.update({ where: { id: member.userId }, data: { fullName: input.fullName, city: input.city } });
      await this.audit(db, member, 'account.profile_update', 'user', member.userId);
    });
  }

  async devices(member: AuthMember): Promise<DeviceView[]> {
    const now = new Date();
    return this.database.run(actorOf(member), async (db) => {
      const sessions = await db.session.findMany({
        where: { userId: member.userId, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { lastSeenAt: 'desc' },
        take: 20,
        select: { id: true, lastSeenAt: true, device: { select: { id: true, kind: true, label: true } } },
      });
      return sessions.map((s) => ({
        id: s.id,
        kind: s.device.kind,
        label: s.device.label ?? '',
        lastSeenAt: s.lastSeenAt.toISOString(),
        current: s.id === member.sessionId,
      }));
    });
  }

  /** Ends every login of this member, this device too (Common p3 "Sab device se logout"). */
  async logoutAll(member: AuthMember): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      await db.session.updateMany({
        where: { userId: member.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'logout_all' },
      });
      await this.audit(db, member, 'auth.logout_all', 'user', member.userId);
    });
  }

  /** "Download my data": a request for Super Admin; one open request at a time. */
  async requestDataExport(member: AuthMember): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      const open = await db.accountRequest.count({
        where: { userId: member.userId, kind: 'DATA_EXPORT', status: 'OPEN' },
      });
      if (open > 0) return;
      await db.accountRequest.create({ data: { userId: member.userId, kind: 'DATA_EXPORT' } });
      await this.audit(db, member, 'account.data_export_request', 'user', member.userId);
    });
  }

  /** True when the member agreed to the Terms and Privacy Policy version that is live now (V3-2). */
  async consentIsCurrent(userId: string, role: AuthMember['role']): Promise<boolean> {
    return this.database.run({ kind: 'member', userId, role }, async (db) => {
      const rows = await db.consent.findMany({
        where: { userId, version: POLICY_VERSION },
        select: { document: true },
      });
      const docs = new Set(rows.map((r) => r.document));
      return docs.has('TERMS') && docs.has('PRIVACY');
    });
  }

  /** The member agrees again after the policy changed. The old rows stay (append-only record). */
  async acceptPolicy(member: AuthMember, version: string): Promise<void> {
    if (version !== POLICY_VERSION) throw new AuthError('POLICY_CHANGED', HttpStatus.CONFLICT);
    await this.database.run(actorOf(member), async (db) => {
      await db.consent.createMany({
        data: [
          { userId: member.userId, document: 'TERMS', version },
          { userId: member.userId, document: 'PRIVACY', version },
        ],
      });
    });
  }

  /**
   * Delete account (Common p3): phone + email + the 6-digit email code, then the account closes at once and the
   * request goes to Super Admin. Super Admin and staff cannot delete themselves here.
   */
  async deleteAccount(
    member: AuthMember,
    input: { phone: string; email: string; proof: string },
  ): Promise<void> {
    if (member.role === 'SUPER_ADMIN' || member.role === 'STAFF') throw new AuthError('DELETE_NOT_ALLOWED', HttpStatus.FORBIDDEN);
    const email = cleanEmail(input.email);
    const phoneHash = keyedHash(this.config.hashSecret, 'phone', `+91${input.phone}`);
    const user = await this.database.run(actorOf(member), (db) =>
      db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { email: true, phoneHash: true } }),
    );
    // One answer for every mismatch, so nobody learns which part was wrong.
    if (user.email !== email || user.phoneHash !== phoneHash) throw new AuthError('DELETE_DETAILS_WRONG', HttpStatus.BAD_REQUEST);
    if (!(await this.otp.useProof({ proof: input.proof, email: input.email, purpose: 'ACCOUNT_DELETE' }))) {
      throw new AuthError('OTP_EXPIRED', HttpStatus.BAD_REQUEST);
    }
    await this.database.run(actorOf(member), async (db) => {
      const now = new Date();
      await db.user.update({ where: { id: member.userId }, data: { status: 'CLOSED' } });
      await db.session.updateMany({
        where: { userId: member.userId, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'account_deleted' },
      });
      await db.accountRequest.create({ data: { userId: member.userId, kind: 'ACCOUNT_DELETE' } });
      await this.audit(db, member, 'account.delete', 'user', member.userId);
    });
  }

  private audit(db: Db, member: AuthMember, action: string, entityType: string, entityId: string): Promise<unknown> {
    // createMany: no RETURNING, so a member may add an audit row it is not allowed to read back.
    return db.auditLog.createMany({
      data: { actorUserId: member.userId, actorRole: member.role, action, entityType, entityId },
    });
  }
}
