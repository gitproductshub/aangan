import { writeAudit } from '../audit/audit.js';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { encryptText, keyedHash, randomToken } from '../common/crypto.js';
import { cleanEmail, isDisposableEmail, normalizeEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { OtpError } from '../otp/otp.errors.js';
import { OtpService } from '../otp/otp.service.js';
import { PolicyService } from '../policy/policy.service.js';
import { AuthError } from './auth.errors.js';
import { AuthService, type DeviceInfo, LOGIN_USER, type LoginResult, type TwoFactorPending } from './auth.service.js';
import { type InviteOffer, openInvite, takeInvite } from './demo-invite.js';
import { openTeamInvite, takePlace, teamEmailHash } from './company-team.js';
import { DemoSettingService } from './demo-setting.service.js';
import { friendCame } from './referral.js';
import { type RegistrationTicket, ticketMatches } from './registration-ticket.js';
import { retiredEmailHash, retiredEmailOwner } from './retired-email.js';

export interface RegisterInput {
  role: Exclude<AccountRole, 'SUPER_ADMIN' | 'STAFF'>;
  /** The Terms / Privacy version the person ticked (both boxes are required by the request rules). */
  policyVersion: string;
  fullName: string;
  /** 10 digits after +91. */
  phone: string;
  email: string;
  city: string;
  /** Proof from POST /otp/email/verify with purpose "register" (the email code on the registration screen). */
  emailProof?: string;
  /** Demo invite of Super Admin (P1 Demo), when the person came with one. */
  inviteCode?: string;
  /** "Invite friends" of another member (Phase 3.8). */
  referralCode?: string;
  /** Ticket from a login that proved this email but found no account (cookie). */
  ticket: RegistrationTicket | null;
  device: DeviceInfo;
  previousSessionToken: string | undefined;
}

/** Why a business member's demo did not start by itself (V5-21 "shak wala account"); shown to Super Admin. */
type ReviewFlag = 'PHONE_USED_DEMO' | 'EMAIL_USED_DEMO' | 'DEVICE_USED_DEMO';

const SYSTEM = { kind: 'system', reason: 'registration' } as const;

/**
 * Registration (V3-2, Common p3, V5-20, V5-21; Phase 1.7). Two steps on the website; one request here:
 * role (one account = one role, for ever) + consent to Terms and Privacy (recorded with the version) + name, +91 phone
 * (one number = one account), verified email (Gmail dots / plus = same person), city. Then the member is logged in.
 *
 * Account state: customer = Active (no demo). Broker / builder / developer / vendor: Demo Mode ON = demo for the
 * role's days, unless the phone, email or this device already had a demo (V5-21) -> Pending with the reason for
 * Super Admin; Demo Mode OFF, or a demo that starts at the approval = Pending (approval queue, P1 Demo). A demo invite
 * of Super Admin gives its own days at once, also then; the one-person-one-demo rule stays.
 */
@Injectable()
export class RegistrationService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly otp: OtpService,
    private readonly auth: AuthService,
    private readonly demo: DemoSettingService,
    private readonly live: LiveEvents,
    private readonly policy: PolicyService,
  ) {}

  /**
   * Early check on the registration screen (owner, 16 Dec): right after the email is verified (and when the phone is
   * typed), say at once if the email or the number already has an account, instead of after "Continue". Only for a
   * proven email (fresh code proof, not used up, or the login ticket), so nobody can test strangers' emails / numbers.
   */
  async check(input: Pick<RegisterInput, 'email' | 'emailProof' | 'ticket'> & { phone?: string }): Promise<{
    emailTaken: boolean;
    emailReserved: boolean;
    phoneTaken: boolean;
  }> {
    const proof = { proof: input.emailProof ?? '', email: input.email, purpose: 'REGISTER' as const };
    const proven = ticketMatches(input.ticket, input.email) || (input.emailProof !== undefined && (await this.otp.proofIsValid(proof)));
    if (!proven) throw new AuthError('EMAIL_NOT_VERIFIED', HttpStatus.BAD_REQUEST);
    const emailNormalized = normalizeEmail(cleanEmail(input.email));
    const phoneHash = input.phone ? keyedHash(this.config.hashSecret, 'phone', `+91${input.phone}`) : null;
    return this.database.run(SYSTEM, async (db) => ({
      emailTaken: (await db.user.findUnique({ where: { emailNormalized }, select: { id: true } })) !== null,
      // Reserved by the account that changed away from it (owner rule 19 Dec).
      emailReserved: (await retiredEmailOwner(db, retiredEmailHash(this.config.hashSecret, emailNormalized))) !== null,
      phoneTaken: phoneHash !== null && (await db.user.findUnique({ where: { phoneHash }, select: { id: true } })) !== null,
    }));
  }

  /** What a demo invite gives, for its page and the registration screen. */
  async invite(code: string): Promise<InviteOffer & { team?: { company: string | null; role: string } }> {
    const { invite, team } = await this.database.run(SYSTEM, async (db) => ({ invite: await openInvite(db, code), team: await openTeamInvite(db, this.config.hashSecret, code) }));
    if (team) return { role: 'BUILDER', days: 0, team: { company: team.company.name, role: team.role } };
    if (!invite) throw new AuthError('INVITE_NOT_VALID', HttpStatus.NOT_FOUND);
    return { role: invite.role, days: invite.days };
  }

  async register(input: RegisterInput): Promise<LoginResult | TwoFactorPending> {
    if (!(await this.policy.isEnough(input.policyVersion))) throw new AuthError('POLICY_CHANGED', HttpStatus.CONFLICT);
    // Temporary / disposable domains never get an account (V5-21); same neutral answer as Send code.
    if (isDisposableEmail(input.email)) throw new OtpError('EMAIL_DISPOSABLE', HttpStatus.BAD_REQUEST);

    const email = cleanEmail(input.email);
    const emailNormalized = normalizeEmail(email);
    const phone = `+91${input.phone}`;
    const phoneHash = keyedHash(this.config.hashSecret, 'phone', phone);
    const retiredHash = retiredEmailHash(this.config.hashSecret, emailNormalized);
    // 1. The email must be proven: a ticket from login (code / Google), else a fresh "register" code proof. Asked
    //    first, so nobody can test which emails / numbers have an account without owning the email (V5-24).
    const fromTicket = ticketMatches(input.ticket, input.email);
    const proof = { proof: input.emailProof ?? '', email: input.email, purpose: 'REGISTER' as const };
    if (!fromTicket && !(input.emailProof && (await this.otp.proofIsValid(proof)))) {
      throw new AuthError('EMAIL_NOT_VERIFIED', HttpStatus.BAD_REQUEST);
    }
    // 2. Email or number already used: said before the one-time proof is used, so the person can fix the phone and
    //    send again without a new code (checked again under a lock in step 3).
    const { invite, team } = await this.database.run(SYSTEM, async (db) => {
      await assertFree(db, emailNormalized, phoneHash, retiredHash);
      if (!input.inviteCode) return { invite: null, team: null };
      return { invite: await openInvite(db, input.inviteCode), team: await openTeamInvite(db, this.config.hashSecret, input.inviteCode) };
    });
    // The team of a company (Phase 6.4): only with the email that was invited; the link alone is not enough.
    if (team && team.emailHash !== teamEmailHash(this.config.hashSecret, emailNormalized)) throw new AuthError('TEAM_INVITE_EMAIL', HttpStatus.CONFLICT);
    // An invite that does not work (any more) is said now, so the person can go on without it.
    if (input.inviteCode && (team ? 'BUILDER' : invite?.role) !== input.role) throw new AuthError('INVITE_NOT_VALID', HttpStatus.CONFLICT);
    if (!fromTicket && !(await this.otp.useProof(proof))) throw new AuthError('EMAIL_NOT_VERIFIED', HttpStatus.BAD_REQUEST);

    const emailHash = keyedHash(this.config.hashSecret, 'demo-email', emailNormalized);
    // The device id is made now if this browser has none, so the one-demo record knows this device (V5-21).
    const device: DeviceInfo = { ...input.device, token: input.device.token ?? randomToken() };
    const deviceHash = keyedHash(this.config.hashSecret, 'device', device.token as string);
    const demo = await this.demo.current();
    // Who comes into a team has no demo of his own: he works in that of the owner.
    const demoDays = team ? null : DemoSettingService.daysFor(demo, input.role, invite?.days);
    const now = new Date();

    // 3. The account, as the trusted registration flow (row-level security: system).
    const user = await this.database.run(SYSTEM, async (db) => {
      // Two registrations with the same email or phone run one after the other, so the checks below cannot be raced.
      await lock(db, `register-email:${emailNormalized}`);
      await lock(db, `register-phone:${phoneHash}`);
      await assertFree(db, emailNormalized, phoneHash, retiredHash);

      // Google id from the login ticket: linked only if no account has it yet (else that account logs in with Google).
      const googleSubjectHash = fromTicket ? input.ticket?.googleSubjectHash : undefined;
      const linkGoogle =
        googleSubjectHash !== undefined &&
        !(await db.user.findUnique({ where: { googleSubjectHash }, select: { id: true } }));

      let status: AccountStatus = 'ACTIVE';
      let demoEndsAt: Date | null = null;
      const flags: ReviewFlag[] = [];
      if (invite && !(await takeInvite(db, invite.id))) throw new AuthError('INVITE_NOT_VALID', HttpStatus.CONFLICT);
      if (demoDays !== null) {
        status = 'PENDING';
        if (demo.enabled || invite) {
          const used = await db.demoGrant.findMany({
            where: { OR: [{ phoneHash }, { emailHash }, { deviceHash }] },
            select: { phoneHash: true, emailHash: true, deviceHash: true },
            take: 20,
          });
          if (used.some((g) => g.phoneHash === phoneHash)) flags.push('PHONE_USED_DEMO');
          if (used.some((g) => g.emailHash === emailHash)) flags.push('EMAIL_USED_DEMO');
          if (used.some((g) => g.deviceHash === deviceHash)) flags.push('DEVICE_USED_DEMO');
          if (flags.length === 0 && (invite || demo.start === 'REGISTRATION')) {
            status = 'DEMO';
            demoEndsAt = new Date(now.getTime() + demoDays * 24 * 60 * 60_000);
          }
        }
      }

      const created = await db.user.create({
        data: {
          role: input.role,
          status,
          fullName: input.fullName,
          email,
          emailNormalized,
          emailVerifiedAt: now,
          ...(linkGoogle ? { googleSubjectHash } : {}),
          phoneHash,
          phoneEncrypted: encryptText(this.config.hashSecret, 'phone', phone),
          city: input.city,
          demoEndsAt,
          demoDaysOwn: invite?.days ?? null,
          reviewFlags: flags,
        },
        select: LOGIN_USER,
      });
      if (team && !(await takePlace(db, team.id, created.id, created.fullName))) throw new AuthError('INVITE_NOT_VALID', HttpStatus.CONFLICT);
      // Consent record (V3-2): who, when, which version; append-only in the database.
      await db.consent.createMany({
        data: [
          { userId: created.id, document: 'TERMS', version: input.policyVersion, acceptedAt: now },
          { userId: created.id, document: 'PRIVACY', version: input.policyVersion, acceptedAt: now },
        ],
      });
      if (input.referralCode) await friendCame(db, input.referralCode, created.id, deviceHash);
      if (status === 'DEMO') await db.demoGrant.create({ data: { userId: created.id, phoneHash, emailHash, deviceHash } });
      await writeAudit(db, {
          actorUserId: created.id,
          actorRole: created.role,
          action: 'auth.register',
          entityType: 'user',
          entityId: created.id,
          // No personal data here: only what Super Admin needs to see at a glance.
          details: { status, emailVia: fromTicket ? input.ticket?.via ?? 'email' : 'email_code', reviewFlags: flags, ...(invite ? { inviteId: invite.id } : {}) },
        });
      if (team) await writeAudit(db, { actorUserId: created.id, actorRole: created.role, action: 'company.join', entityType: 'company', entityId: team.companyId, details: { to: team.role } });
      return created;
    });

    // A new account in the approval queue: open Super Admin screens show it at once (P1 Demo, live sync).
    if (user.status === 'PENDING') {
      const admins = await this.database.run(SYSTEM, (db) =>
        db.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } }),
      );
      for (const admin of admins) this.live.tell(admin.id, 'approvals');
    }

    if (team) this.live.tell(team.company.ownerId, 'account');

    // 4. Logged in straight away (V3-2: dashboard after registration). No "Remember me" box on registration:
    //    the session ends with the browser (owner rule 15 Dec, V5 point 26).
    return this.auth.startSession(user, 'register', {
      rememberMe: false,
      device,
      previousSessionToken: input.previousSessionToken,
    });
  }
}

async function assertFree(db: Db, emailNormalized: string, phoneHash: string, retiredHash: string): Promise<void> {
  if (await db.user.findUnique({ where: { emailNormalized }, select: { id: true } })) {
    throw new AuthError('EMAIL_TAKEN', HttpStatus.CONFLICT);
  }
  // An email some account changed away from stays reserved for it (owner rule 19 Dec). Told only after the email was
  // proven (step 1 above), so it leaks nothing.
  if (await retiredEmailOwner(db, retiredHash)) throw new AuthError('EMAIL_RESERVED', HttpStatus.CONFLICT);
  if (await db.user.findUnique({ where: { phoneHash }, select: { id: true } })) {
    throw new AuthError('PHONE_TAKEN', HttpStatus.CONFLICT);
  }
}

async function lock(db: Db, key: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
