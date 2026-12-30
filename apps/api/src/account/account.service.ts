import { type AuditAction, writeAudit } from '../audit/audit.js';
import { BadRequestException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { pageSizesFor, RERA_ROLES } from '@aangan/validation';
import { AuthError } from '../auth/auth.errors.js';
import type { AuthMember } from '../auth/auth.service.js';
import { lockUrl } from '../auth/lock-link.js';
import { retiredEmailHash, retiredEmailOwner } from '../auth/retired-email.js';
import { decryptText, encryptText, keyedHash } from '../common/crypto.js';
import { cleanEmail, isDisposableEmail, normalizeEmail } from '../common/email.js';
import type { Locale } from '../common/locale.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { OtpError } from '../otp/otp.errors.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { OtpService } from '../otp/otp.service.js';
import { PolicyService } from '../policy/policy.service.js';
import { openPendingSecret, sealPendingSecret } from '../auth/two-factor-ticket.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { dataReady } from './my-data.service.js';
import { maskPhone, PhoneChangeService, type PhoneChangeState } from './phone-change.service.js';
import { ReraService, type ReraState } from './rera.service.js';
import { newTotpSecret } from '../auth/totp.js';

export interface ProfileView {
  fullName: string;
  email: string;
  city: string | null;
  /** The +91 number with the middle hidden, e.g. "+91 98••••3210" (V5-24: never the full number on screen). */
  phoneMasked: string | null;
  phoneChange: PhoneChangeState;
  /** Builder and developer only. */
  rera: ReraState | null;
  dataRequestOpen: boolean;
  /** The copy of his data can be downloaded until then (Phase 10.7). */
  dataReadyUntil: string | null;
  /** Two-step login (authenticator): on / off, whether the member can switch it off (V5-23), unused backup codes. */
  twoFactor: { enabled: boolean; forced: boolean; backupCodesLeft: number };
}

export interface DeviceView {
  id: string;
  kind: 'PHONE' | 'COMPUTER';
  label: string;
  lastSeenAt: string;
  current: boolean;
}

const actorOf = (m: AuthMember): DbActor => ({ kind: 'member', userId: m.userId, role: m.role });

/** "ra••••@gmail.com": enough for the real owner to recognise the address, not enough to read it. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '••••';
  const name = email.slice(0, at);
  return `${name.slice(0, Math.min(2, name.length - 1) || 1)}••••${email.slice(at)}`;
}

/** Settings of the member's own account (Common p3-4): profile, devices, data request, consent, account delete. */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly otp: OtpService,
    private readonly twoFactor: TwoFactorService,
    private readonly messaging: MessagingService,
    private readonly live: LiveEvents,
    private readonly policy: PolicyService,
    private readonly phoneChange: PhoneChangeService,
    private readonly rera: ReraService,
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
      const backupCodesLeft = await db.twoFactorBackupCode.count({ where: { userId: member.userId, usedAt: null } });
      const phone = user.phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', user.phoneEncrypted) : null;
      return {
        fullName: user.fullName,
        email: user.email,
        city: user.city,
        phoneMasked: phone ? maskPhone(phone) : null,
        phoneChange: await this.phoneChange.state(db, member.userId),
        rera: (RERA_ROLES as readonly string[]).includes(member.role) && !member.team ? await this.rera.state(db, member.userId) : null,
        dataRequestOpen: open > 0,
        dataReadyUntil: (await dataReady(db, member.userId))?.toISOString() ?? null,
        twoFactor: { enabled: user.twoFactorEnabledAt !== null, forced: await this.twoFactor.forced(member.role), backupCodesLeft },
      };
    });
  }

  /** V5-35: only a number this role may choose (100 = Super Admin and staff). */
  async saveRowsPerPage(member: AuthMember, rows: number): Promise<void> {
    if (!pageSizesFor(member.role).includes(rows)) throw new BadRequestException();
    await this.database.run(actorOf(member), (db) => db.user.update({ where: { id: member.userId }, data: { rowsPerPage: rows } }));
  }

  /** Two-step login, step 1: a new key + QR to scan; `pending` comes back with the first code. */
  async twoFactorStart(member: AuthMember): Promise<{ secret: string; qrSvg: string; pending: string }> {
    if (await this.twoFactorMadeAt(member)) throw new AuthError('TWO_FACTOR_ALREADY_ON', HttpStatus.CONFLICT);
    return this.pendingSecret(member, null);
  }

  /**
   * New phone (owner, 21 Dec 2026, 2FA recovery): a code of the old authenticator, or a backup code when that phone is
   * gone, gives a new key. The old authenticator works until the new one's first code is right (twoFactorEnable).
   */
  async twoFactorReplace(member: AuthMember, code: string): Promise<{ secret: string; qrSvg: string; pending: string }> {
    await this.twoFactor.check(member.userId, code, true);
    return this.pendingSecret(member, await this.twoFactorMadeAt(member));
  }

  /** Step 2: the first code from the app switches 2FA on (or changes the authenticator). Gives the new backup codes. */
  async twoFactorEnable(member: AuthMember, sealed: string, code: string): Promise<{ backupCodes: string[] }> {
    const pending = openPendingSecret(this.config.hashSecret, sealed, member.userId);
    if (!pending) throw new AuthError('TWO_FACTOR_EXPIRED', HttpStatus.BAD_REQUEST);
    const backupCodes = await this.twoFactor.enable(member.userId, code, pending.secret, pending.replaces);
    const action = pending.replaces ? 'account.two_factor_replaced' : 'account.two_factor_on';
    await this.database.run(actorOf(member), (db) => this.audit(db, member, action, 'user', member.userId));
    return { backupCodes };
  }

  /** 10 new backup codes (the old ones stop working), after a code from the authenticator app. */
  async twoFactorBackupCodes(member: AuthMember, code: string): Promise<{ backupCodes: string[] }> {
    await this.twoFactor.check(member.userId, code);
    return this.database.run(actorOf(member), async (db) => {
      const backupCodes = await this.twoFactor.newBackupCodes(db, member.userId);
      await this.audit(db, member, 'account.two_factor_backup_new', 'user', member.userId);
      return { backupCodes };
    });
  }

  /** Switches 2FA off, with a right code. Not possible for Super Admin, staff, or a role Super Admin forces it on. */
  async twoFactorDisable(member: AuthMember, code: string): Promise<void> {
    if (await this.twoFactor.forced(member.role)) throw new AuthError('TWO_FACTOR_FORCED', HttpStatus.FORBIDDEN);
    await this.twoFactor.check(member.userId, code, true);
    await this.database.run(actorOf(member), async (db) => {
      await this.twoFactor.clear(db, member.userId);
      await this.audit(db, member, 'account.two_factor_off', 'user', member.userId);
    });
  }

  private async twoFactorMadeAt(member: AuthMember): Promise<Date | null> {
    const user = await this.database.run(actorOf(member), (db) =>
      db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { twoFactorEnabledAt: true } }),
    );
    return user.twoFactorEnabledAt;
  }

  private async pendingSecret(member: AuthMember, replaces: Date | null): Promise<{ secret: string; qrSvg: string; pending: string }> {
    const secret = newTotpSecret();
    const { qrSvg } = await this.twoFactor.newSecret(member.email, secret);
    return { secret, qrSvg, pending: sealPendingSecret(this.config.hashSecret, member.userId, secret, replaces) };
  }

  async updateProfile(member: AuthMember, input: { fullName: string; city: string }): Promise<void> {
    // Aangan's own account keeps its name (Phase 10.9).
    if (member.house) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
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
    // Every other open screen leaves at once (live sync, owner 17 Dec).
    this.live.tell(member.userId, 'session');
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

  /**
   * Did the member agree to the Terms and Privacy Policy that count now (V3-2)? A small fix after that is not asked again
   * (owner, 23 Dec 2026). Super Admin publishes them for Aangan, so he is not asked to agree to his own text.
   */
  async consent(member: AuthMember): Promise<{ current: boolean; policyVersion: string; first: boolean }> {
    const { version, enough } = await this.policy.live();
    if (member.role === 'SUPER_ADMIN') return { current: true, policyVersion: version, first: false };
    const [rows, ever] = await this.database.run(actorOf(member), async (db) => [
      await db.consent.findMany({ where: { userId: member.userId, version: { in: enough } }, select: { document: true } }),
      await db.consent.count({ where: { userId: member.userId } }),
    ]);
    const docs = new Set(rows.map((r) => r.document));
    return { current: docs.has('TERMS') && docs.has('PRIVACY'), policyVersion: version, first: ever === 0 };
  }

  /** The member agrees again after the policy changed. The old rows stay (append-only record). */
  async acceptPolicy(member: AuthMember, version: string): Promise<void> {
    if (!(await this.policy.isEnough(version))) throw new AuthError('POLICY_CHANGED', HttpStatus.CONFLICT);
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
    // His place in a team is free again; what he did stays with the company (Phase 6.4).
    if (member.team) await this.database.run({ kind: 'system', reason: 'account deleted' }, (db) => db.companyMember.updateMany({ where: { userId: member.userId, leftAt: null }, data: { leftAt: new Date() } }));
    this.live.tell(member.userId, 'session');
  }

  // Email change (V5-24 "email badalne se pehle purane email par OTP", owner 18 Dec, Phase 1.11e).
  // Step 1: a code to the CURRENT email; right = a 10-minute proof. Step 2: a code to the NEW email (only with that
  // proof); right = the email changes. The old email gets "Your email was changed. Not you? Lock". Name, role, plan and
  // data stay: they hang on the account id, not on the email. Whether the new email is used by another account is told
  // only after the new email's code was right (no enumeration, CLAUDE.md section 3).

  /** Step 1: sends the code to the member's current email. Same OTP rules as login (V5-20). */
  async emailChangeSendOld(member: AuthMember, locale: Locale): Promise<{ resendAfterSeconds: number; expiresInSeconds: number }> {
    return this.otp.sendEmail({ email: await this.currentEmail(member), purpose: 'EMAIL_CHANGE_OLD', locale });
  }

  /** Step 1 check: the right code gives `oldProof` for step 2. */
  async emailChangeVerifyOld(member: AuthMember, code: string): Promise<{ oldProof: string }> {
    const { proof } = await this.otp.verifyEmail({ email: await this.currentEmail(member), purpose: 'EMAIL_CHANGE_OLD', code });
    return { oldProof: proof };
  }

  /** Step 2: sends the code to the new email, only after step 1. */
  async emailChangeSendNew(
    member: AuthMember,
    input: { email: string; oldProof: string; locale: Locale },
  ): Promise<{ resendAfterSeconds: number; expiresInSeconds: number }> {
    await this.emailChangeChecks(member, input);
    return this.otp.sendEmail({ email: input.email, purpose: 'EMAIL_CHANGE_NEW', locale: input.locale });
  }

  /** Step 2 check: the right code changes the email, ends nothing else, and warns the old email. */
  async emailChangeConfirm(member: AuthMember, input: { email: string; oldProof: string; code: string }): Promise<{ email: string }> {
    const current = await this.emailChangeChecks(member, input);
    const { proof: newProof } = await this.otp.verifyEmail({ email: input.email, purpose: 'EMAIL_CHANGE_NEW', code: input.code });
    const email = cleanEmail(input.email);
    const emailNormalized = normalizeEmail(email);
    // The new email is proven to be this member's now, so saying "already used" leaks nothing.
    // Old emails stay reserved for the account that changed away from them (owner rule 19 Dec): another member's old
    // email counts as taken; this member's own old email may be taken back.
    const newRetiredHash = retiredEmailHash(this.config.hashSecret, emailNormalized);
    const { taken, reservedBy } = await this.database.run({ kind: 'system', reason: 'email change' }, async (db) => ({
      taken: await db.user.findUnique({ where: { emailNormalized }, select: { id: true } }),
      reservedBy: await retiredEmailOwner(db, newRetiredHash),
    }));
    if ((taken && taken.id !== member.userId) || (reservedBy && reservedBy !== member.userId)) {
      throw new AuthError('EMAIL_TAKEN', HttpStatus.CONFLICT);
    }
    const oldUsed = await this.otp.useProof({ proof: input.oldProof, email: current, purpose: 'EMAIL_CHANGE_OLD' });
    const newUsed = await this.otp.useProof({ proof: newProof, email, purpose: 'EMAIL_CHANGE_NEW' });
    if (!oldUsed || !newUsed) throw new AuthError('EMAIL_CHANGE_RESTART', HttpStatus.BAD_REQUEST);
    try {
      await this.database.run(actorOf(member), async (db) => {
        await db.user.update({
          where: { id: member.userId },
          // The Google link is cleared: Google login now works only with a Google account of the NEW email (linked on its
          // first Google login), so the old address cannot log in any more.
          data: { email, emailNormalized, emailVerifiedAt: new Date(), googleSubjectHash: null },
        });
        // The old email is now reserved for this account; taking an own old email back frees its reservation.
        await db.retiredEmail.deleteMany({ where: { emailHash: newRetiredHash, userId: member.userId } });
        await db.retiredEmail.createMany({
          data: [{ emailHash: retiredEmailHash(this.config.hashSecret, normalizeEmail(current)), userId: member.userId }],
          skipDuplicates: true,
        });
        // The old address is kept encrypted (never plain) so Super Admin can put it back after a lock.
        await this.audit(db, member, 'account.email_change', 'user', member.userId, {
          oldEmailEncrypted: encryptText(this.config.hashSecret, 'audit-email', current),
          alert: 'old_email',
        });
      });
    } catch (e) {
      // Two accounts took the same new email at the same moment: the unique index stops the second.
      if ((e as { code?: unknown }).code === 'P2002') throw new AuthError('EMAIL_TAKEN', HttpStatus.CONFLICT);
      throw e;
    }
    // Other open screens show the new email at once (live sync).
    this.live.tell(member.userId, 'account');
    try {
      await this.messaging.sendEmailChangedNotice(current, maskEmail(email), lockUrl(this.config, member.userId, 'email_change_link'));
    } catch {
      // The change is done; a failing alert never undoes it (the audit entry stays for Super Admin).
      this.logger.warn('Email-changed alert could not be sent');
    }
    return { email };
  }

  /** Step 1 proof still fresh, the new email is not the current one and is a normal address. Returns the current email. */
  private async emailChangeChecks(member: AuthMember, input: { email: string; oldProof: string }): Promise<string> {
    const current = await this.currentEmail(member);
    if (!(await this.otp.proofIsValid({ proof: input.oldProof, email: current, purpose: 'EMAIL_CHANGE_OLD' }))) {
      throw new AuthError('EMAIL_CHANGE_RESTART', HttpStatus.BAD_REQUEST);
    }
    if (normalizeEmail(cleanEmail(input.email)) === normalizeEmail(current)) throw new AuthError('EMAIL_SAME', HttpStatus.BAD_REQUEST);
    // Temporary addresses never (V5-21); the website says only "use another email".
    if (isDisposableEmail(input.email)) throw new OtpError('EMAIL_DISPOSABLE', HttpStatus.BAD_REQUEST);
    return current;
  }

  private async currentEmail(member: AuthMember): Promise<string> {
    const user = await this.database.run(actorOf(member), (db) =>
      db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { email: true } }),
    );
    return user.email;
  }

  private audit(
    db: Db,
    member: AuthMember,
    action: AuditAction,
    entityType: string,
    entityId: string,
    details?: Prisma.InputJsonObject,
  ): Promise<void> {
    return writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action, entityType, entityId, details });
  }
}
