import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { closeAgreements, closeProjects } from '../agreements/agreement-close.js';
import { maskEmail } from '../account/account.service.js';
import { writeAudit } from '../audit/audit.js';
import { assertFree, usedDemo } from '../auth/account-free.js';
import type { AuthMember } from '../auth/auth.service.js';
import { DemoSettingService } from '../auth/demo-setting.service.js';
import { lockUrl, websiteOrigin } from '../auth/lock-link.js';
import { oldEmailsOf, retiredEmailHash } from '../auth/retired-email.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { encryptText, keyedHash } from '../common/crypto.js';
import { cleanEmail, isDisposableEmail, normalizeEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { GoneFilesService } from '../listings/gone-files.service.js';
import { LiveEvents } from '../live/live-events.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { OtpError } from '../otp/otp.errors.js';
import { actorOf, backSince, DAY_MS, MEMBER_ROLES, memberEntry, type MemberRole, refuse } from './members.service.js';

export interface NewMember {
  role: MemberRole;
  fullName: string;
  /** 10 digits after +91. */
  phone: string;
  email: string;
  city: string;
  /** A customer has no demo: he is active in any case. */
  as: 'demo' | 'active';
}
export type MemberChange = Pick<NewMember, 'fullName' | 'phone' | 'email' | 'city'>;

/** Super Admin's own hand on an account (P1 Master Control; Phase 10.7): add a member, correct one, close one, open it again for 30 days, delete it for good. */
@Injectable()
export class MemberControlService {
  private readonly logger = new Logger(MemberControlService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly demo: DemoSettingService,
    private readonly messaging: MessagingService,
    private readonly live: LiveEvents,
    private readonly gone: GoneFilesService,
  ) {}

  /**
   * A new member (owner, 30/12/2026): the checks of the registration. Nobody agrees to the Terms for him and nobody proves his email for him: both
   * happen at his first login. No free demo for a person who had one.
   */
  async add(admin: AuthMember, input: NewMember): Promise<{ id: string; mailed: boolean }> {
    await this.twoFactor.requireFresh(admin);
    if (isDisposableEmail(input.email)) throw new OtpError('EMAIL_DISPOSABLE', HttpStatus.BAD_REQUEST);
    const email = cleanEmail(input.email);
    const emailNormalized = normalizeEmail(email);
    const phone = `+91${input.phone}`;
    const phoneHash = this.phoneHash(phone);
    const emailHash = this.demoEmail(emailNormalized);
    const roleDays = DemoSettingService.daysFor(await this.demo.current(), input.role);
    const days = input.as === 'demo' ? roleDays : null;
    const id = await this.database.run(actorOf(admin), async (db) => {
      await assertFree(db, emailNormalized, phoneHash, retiredEmailHash(this.config.hashSecret, emailNormalized), true);
      if (days !== null && (await usedDemo(db, { phoneHash, emailHash })).length > 0) throw refuse('DEMO_USED', HttpStatus.CONFLICT);
      const user = await db.user.create({
        data: {
          role: input.role,
          status: days === null ? 'ACTIVE' : 'DEMO',
          fullName: input.fullName,
          email,
          emailNormalized,
          phoneHash,
          phoneEncrypted: encryptText(this.config.hashSecret, 'phone', phone),
          city: input.city,
          demoEndsAt: days === null ? null : new Date(Date.now() + days * DAY_MS),
        },
        select: { id: true },
      });
      if (days !== null) await db.demoGrant.create({ data: { userId: user.id, phoneHash, emailHash, deviceHash: null } });
      await writeAudit(db, memberEntry(admin, 'member.add', user.id, { as: days === null ? 'active' : 'demo', ...(days === null ? {} : { days }) }));
      return user.id;
    });
    this.live.tell(admin.userId, 'approvals');
    const mailed = await this.mail('added', () => this.messaging.sendMemberAdded(email, `${websiteOrigin(this.config)}/login`));
    return { id, mailed };
  }

  /** Name, city, number, email of a member, corrected by Super Admin. The role never. Another email ends every login, and the old one stays kept for this account. */
  async edit(admin: AuthMember, id: string, input: MemberChange, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    if (isDisposableEmail(input.email)) throw new OtpError('EMAIL_DISPOSABLE', HttpStatus.BAD_REQUEST);
    const email = cleanEmail(input.email);
    const emailNormalized = normalizeEmail(email);
    const phone = `+91${input.phone}`;
    const phoneHash = this.phoneHash(phone);
    const oldEmail = await this.database.run(actorOf(admin), async (db) => {
      const user = await db.user.findFirst({ where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } }, select: { fullName: true, city: true, email: true, emailNormalized: true, phoneHash: true, status: true } });
      if (!user) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      if (user.status === 'CLOSED') throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      const other = { email: user.email !== email, phone: user.phoneHash !== phoneHash };
      const newHash = retiredEmailHash(this.config.hashSecret, emailNormalized);
      await assertFree(db, other.email ? emailNormalized : null, other.phone ? phoneHash : null, other.email ? newHash : null, true, id);
      const changed = [user.fullName !== input.fullName && 'name', user.city !== input.city && 'city', other.phone && 'phone', other.email && 'email'].filter((c) => c !== false);
      if (changed.length === 0) throw refuse('NOTHING_CHANGED', HttpStatus.CONFLICT);
      await db.user.update({
        where: { id },
        data: {
          fullName: input.fullName,
          city: input.city,
          ...(other.phone && { phoneHash, phoneEncrypted: encryptText(this.config.hashSecret, 'phone', phone), phoneVerifiedAt: null }),
          // Proven again by his next login; the Google link belongs to the email that goes.
          ...(other.email && { email, emailNormalized, emailVerifiedAt: null, googleSubjectHash: null }),
        },
      });
      if (other.phone) {
        await db.phoneChange.updateMany({ where: { userId: id, status: 'WAITING' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
        await this.keepDemoOf(db, id, user.phoneHash, '');
      }
      if (other.email) {
        await db.retiredEmail.deleteMany({ where: { emailHash: newHash, userId: id } });
        if (user.emailNormalized !== emailNormalized) {
          await db.retiredEmail.createMany({ data: [{ emailHash: retiredEmailHash(this.config.hashSecret, user.emailNormalized), userId: id }], skipDuplicates: true });
        }
        await db.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'email_changed_by_admin' } });
      }
      const sealed: Prisma.InputJsonObject = other.email ? { oldEmailEncrypted: encryptText(this.config.hashSecret, 'audit-email', user.email) } : {};
      await writeAudit(db, memberEntry(admin, 'member.edit', id, { reason, changed, ...sealed }));
      return other.email ? user.email : null;
    });
    this.live.tell(id, oldEmail ? 'session' : 'account');
    this.live.tell(admin.userId, 'approvals');
    if (oldEmail) await this.mail('changed', () => this.messaging.sendEmailChangedNotice(oldEmail, maskEmail(email), lockUrl(this.config, id, 'email_change_link')));
  }

  /** Closed at once like the member's own "Delete account": off everywhere, logged out. Nothing is lost for 30 days. */
  async close(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      const user = await db.user.findFirst({ where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } }, select: { status: true } });
      if (!user) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      const { count } = await db.user.updateMany({ where: { id, status: { equals: user.status, not: 'CLOSED' } }, data: { status: 'CLOSED' } });
      if (count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await db.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'account_closed' } });
      await db.companyMember.updateMany({ where: { userId: id, leftAt: null }, data: { leftAt: new Date() } });
      await writeAudit(db, memberEntry(admin, 'member.close', id, { from: user.status, reason }));
    });
    this.live.tell(id, 'session');
    this.live.tell(admin.userId, 'approvals');
  }

  /** "Open again" within 30 days, as it was before; also one that was closed as a duplicate (what went to the other account stays there). */
  async open(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      const user = await db.user.findFirst({ where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } }, select: { status: true, statusBeforeClose: true, closedAt: true, forgottenAt: true } });
      if (!user) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      if (user.status !== 'CLOSED' || user.forgottenAt || !user.closedAt) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      if (user.closedAt <= backSince()) throw refuse('BACK_OVER', HttpStatus.CONFLICT);
      const status = user.statusBeforeClose ?? 'PENDING';
      const { count } = await db.user.updateMany({ where: { id, status: 'CLOSED' }, data: { status, mergedIntoId: null } });
      if (count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await db.accountRequest.updateMany({ where: { userId: id, kind: 'ACCOUNT_DELETE', status: 'OPEN' }, data: { status: 'DONE', outcome: 'OPENED', handledAt: new Date(), handledBy: admin.userId } });
      await writeAudit(db, memberEntry(admin, 'member.open_closed', id, { to: status, reason }));
    });
    this.live.tell(admin.userId, 'approvals');
  }

  /**
   * For good, only when the 30 days are over, never by itself (the database asks both again). What had a free demo stays known as a keyed hash, so a
   * new account with the same email or number waits for his decision (owner rule 19/12/2026).
   */
  async forget(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const { pictures, others } = await this.database.run(actorOf(admin), async (db) => {
      const user = await db.user.findFirst({ where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } }, select: { emailNormalized: true, phoneHash: true, closedAt: true, forgottenAt: true } });
      if (!user) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      if (!user.closedAt || user.forgottenAt) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      if (user.closedAt > backSince()) throw refuse('BACK_RUNS', HttpStatus.CONFLICT);
      const emails = [user.emailNormalized, ...(await oldEmailsOf(db, this.config.hashSecret, id)).map((e) => normalizeEmail(e.email))];
      for (const email of emails) await this.keepDemoOf(db, id, user.phoneHash, this.demoEmail(email));
      const [listings, projects, broker, shop, company] = [
        await db.listing.findMany({ where: { ownerId: id }, select: { id: true } }),
        await db.project.findMany({ where: { company: { ownerId: id } }, select: { id: true } }),
        await db.brokerProfile.findUnique({ where: { userId: id }, select: { photoId: true } }),
        await db.vendorShop.findUnique({ where: { userId: id }, select: { photoId: true } }),
        await db.company.findUnique({ where: { ownerId: id }, select: { logoId: true, bannerId: true } }),
      ];
      const told = [...(await closeAgreements(db, listings.map((l) => l.id), 'PROPERTY_REMOVED')), ...(await closeProjects(db, projects.map((p) => p.id)))];
      const [done] = await db.$queryRaw<{ ok: boolean }[]>`SELECT app_forget_member(${id}::uuid) AS ok`;
      if (!done?.ok) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, memberEntry(admin, 'member.forget', id, { reason }));
      return { pictures: [broker?.photoId, shop?.photoId, company?.logoId, company?.bannerId].filter((p) => typeof p === 'string'), others: told.filter((who) => who !== id) };
    });
    for (const who of others) this.live.tell(who, 'agreements');
    // The photos of his properties go with the deleted files every minute (GoneFilesService); his own picture, logo and banner now.
    for (const picture of pictures) await this.gone.takeAway(picture, 'PHOTO');
    this.live.tell(admin.userId, 'approvals');
  }

  /** What had a free demo stays known when it no longer stands on the account. */
  private async keepDemoOf(db: Db, id: string, phoneHash: string | null, emailHash: string): Promise<void> {
    const had = await db.demoGrant.findMany({ where: { userId: id }, select: { phoneHash: true, emailHash: true } });
    if (had.length === 0 || had.some((g) => g.phoneHash === (phoneHash ?? '') && (!emailHash || g.emailHash === emailHash))) return;
    await db.demoGrant.create({ data: { userId: id, phoneHash: phoneHash ?? '', emailHash, deviceHash: null } });
  }

  /** What was done stands, also when the email does not go out. */
  private async mail(what: string, send: () => Promise<void>): Promise<boolean> {
    try {
      await send();
      return true;
    } catch {
      this.logger.warn(`The email "${what}" to a member could not be sent`);
      return false;
    }
  }

  private readonly phoneHash = (phone: string) => keyedHash(this.config.hashSecret, 'phone', phone);
  private readonly demoEmail = (normalized: string) => keyedHash(this.config.hashSecret, 'demo-email', normalized);
}

