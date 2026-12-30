import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { SHARES } from '../agreements/agreement-state.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { openAgain } from '../auth/holds.service.js';
import { oldEmailsOf, retiredEmailHash } from '../auth/retired-email.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { encryptText, keyedHash } from '../common/crypto.js';
import { normalizeEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { type AccountStatus, Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { actorOf, holdData, MEMBER_ROLES, memberEntry, refuse } from './members.service.js';

/** One action for the accounts ticked in the Members list. */
export const TOGETHER_ACTIONS = ['reject', 'suspend', 'block', 'restore'] as const;
export type TogetherAction = (typeof TOGETHER_ACTIONS)[number];
export interface DoneTogether {
  done: number;
  /** Left out: already in that state, decided meanwhile, or closed. */
  skipped: number;
}

/** Super Admin's tools on a member's account (P1 Members, V5-23; Phase 2.2). Runs as the Super Admin, like MembersService. */
@Injectable()
export class MemberToolsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly live: LiveEvents,
  ) {}

  /** Force logout / session reset: one device, or all of them. Nothing logged in there any more = nothing to do. */
  async logout(admin: AuthMember, id: string, deviceId?: string): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      await this.member(db, id);
      const ended = await db.session.updateMany({
        where: { userId: id, revokedAt: null, deviceId },
        data: { revokedAt: new Date(), revokeReason: 'logout_by_admin' },
      });
      if (ended.count > 0) await writeAudit(db, memberEntry(admin, 'member.logout', id, { devices: deviceId ? 'one' : 'all' }));
    });
    this.live.tell(id, 'session');
  }

  /**
   * Lost phone and lost backup codes (owner, 21 Dec 2026): two-step login goes off, so the member can log in and set a new
   * authenticator. Where the role must have it, the next login asks for the setup.
   */
  async resetTwoFactor(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      await this.member(db, id);
      if (!(await this.twoFactor.clear(db, id))) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, memberEntry(admin, 'member.two_factor_reset', id, { reason }));
    });
    this.live.tell(id, 'account');
  }

  /**
   * Gives a reserved old email back to the account (the member locked it: "someone changed my email", V5-23, owner 19 Dec).
   * The email in use now is reserved in its place, and every login ends. The account stays suspended until it is opened.
   */
  async giveEmailBack(admin: AuthMember, id: string, changeId: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      const user = await this.member(db, id);
      if (user.status === 'CLOSED') throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      const { email, emailHash } = await this.oldEmail(db, id, changeId);
      const freed = await db.retiredEmail.deleteMany({ where: { emailHash, userId: id } });
      // The reservation is what keeps the email unique, so whoever removes it first is the only one who goes on.
      if (freed.count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await db.user.update({
        where: { id },
        // The Google link belongs to the email that goes: the next Google login with the old email links it again.
        data: { email, emailNormalized: normalizeEmail(email), googleSubjectHash: null },
      });
      await db.retiredEmail.createMany({
        data: [{ emailHash: retiredEmailHash(this.config.hashSecret, normalizeEmail(user.email)), userId: id }],
        skipDuplicates: true,
      });
      await db.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'email_given_back' } });
      const oldEmailEncrypted = encryptText(this.config.hashSecret, 'audit-email', user.email);
      await writeAudit(db, memberEntry(admin, 'member.email_back', id, { reason, oldEmailEncrypted }));
    });
    this.live.tell(id, 'session');
  }

  /**
   * Frees a reserved old email (owner rule 19 Dec: only Super Admin does): a new account may use it. If this account had a
   * demo, the email stays in the demo memory, so freeing it never opens a second free demo (V5-21).
   */
  async freeEmail(admin: AuthMember, id: string, changeId: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      const user = await this.member(db, id);
      const { email, emailHash } = await this.oldEmail(db, id, changeId);
      const freed = await db.retiredEmail.deleteMany({ where: { emailHash, userId: id } });
      if (freed.count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      if ((await db.demoGrant.count({ where: { userId: id } })) > 0) {
        const demoEmail = keyedHash(this.config.hashSecret, 'demo-email', normalizeEmail(email));
        await db.demoGrant.create({ data: { userId: id, phoneHash: user.phoneHash ?? '', emailHash: demoEmail, deviceHash: null } });
      }
      await writeAudit(db, memberEntry(admin, 'member.email_free', id, { reason }));
    });
    this.live.tell(admin.userId, 'approvals');
  }

  /**
   * One person made two accounts (P1 Members): `id` stays, `otherId` is closed for ever and logged out. The closed one keeps
   * its email and phone until the final delete, so neither can start a third account. Each Part that gives members data
   * (listings, leads, plans) moves that data here; `member-tools.e2e.spec.ts` fails when a new table is forgotten.
   */
  async merge(admin: AuthMember, id: string, otherId: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    if (id === otherId) throw refuse('MERGE_NOT_POSSIBLE', HttpStatus.BAD_REQUEST);
    await this.database.run(actorOf(admin), async (db) => {
      // Both rows are held until the end: merging A into B and B into A at the same moment can never close both.
      await db.$queryRaw`SELECT 1 FROM users WHERE id IN (${id}::uuid, ${otherId}::uuid) ORDER BY id FOR UPDATE`;
      const kept = await this.member(db, id);
      const other = await this.member(db, otherId);
      if (kept.status === 'CLOSED' || other.status === 'CLOSED') throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      if (kept.role !== other.role) throw refuse('MERGE_NOT_POSSIBLE', HttpStatus.BAD_REQUEST);
      // The open account must not disappear into one that is waiting, over or blocked.
      if (other.status === 'ACTIVE' && kept.status !== 'ACTIVE') throw refuse('MERGE_OTHER_ACTIVE', HttpStatus.CONFLICT);
      // Somebody of a team has no company of his own (Phase 6.4): he leaves it first, then the two become one.
      if ((await db.companyMember.count({ where: { userId: { in: [id, otherId] }, leftAt: null } })) > 0) throw refuse('MERGE_NOT_POSSIBLE', HttpStatus.CONFLICT);
      const now = new Date();
      await db.user.update({ where: { id: otherId }, data: { status: 'CLOSED', mergedIntoId: id } });
      // The properties, what was saved and the enquiries go along; the rest stays with the closed account.
      await db.listing.updateMany({ where: { ownerId: otherId }, data: { ownerId: id } });
      await db.listingFile.updateMany({ where: { ownerId: otherId }, data: { ownerId: id } });
      const saved = await db.savedListing.findMany({ where: { userId: otherId }, orderBy: { id: 'asc' }, select: { listingId: true } });
      await db.savedListing.createMany({ data: saved.map(({ listingId }) => ({ userId: id, listingId })), skipDuplicates: true });
      // The enquiries too, with their visits; one that both accounts sent stays with the closed one.
      await db.enquiry.updateMany({ where: { toId: otherId, fromId: { not: id }, listing: { enquiries: { none: { toId: id } } } }, data: { toId: id } });
      await db.enquiry.updateMany({ where: { fromId: otherId, toId: { not: id }, listing: { enquiries: { none: { fromId: id } } } }, data: { fromId: id } });
      await db.enquiry.updateMany({ where: { fromId: otherId, toId: { not: id }, project: { enquiries: { none: { fromId: id } } } }, data: { fromId: id } });
      await db.enquiry.updateMany({ where: { fromId: otherId, toId: { not: id }, shop: { enquiries: { none: { fromId: id } } } }, data: { fromId: id } });
      // What he looks for, the friends he invited, and the stars he got (Phase 3.8); who rated both accounts counts once.
      await db.requirement.updateMany({ where: { userId: otherId }, data: { userId: id } });
      await db.referral.updateMany({ where: { fromId: otherId, toId: { not: id } }, data: { fromId: id } });
      const rated = await db.rating.findMany({ where: { toId: id }, select: { fromId: true } });
      await db.rating.updateMany({ where: { toId: otherId, fromId: { notIn: [id, ...rated.map((r) => r.fromId)] } }, data: { toId: id } });
      // The agreements go along with the names that stand on them, and what somebody writes for him or he writes for somebody (Phase 3.9).
      // The same property given to both accounts by another broker: the one of the closed account stays with it (Phase 5.6).
      const open = { kind: { in: [...SHARES, 'PROJECT', 'WORK'] }, status: { in: ['PENDING', 'COUNTER', 'ACTIVE'] } };
      const both = await db.agreement.findMany({ where: { ...open, toId: id }, select: { listingId: true, projectId: true } });
      const same = [{ listingId: { in: both.flatMap((a) => a.listingId ?? []) } }, { projectId: { in: both.flatMap((a) => a.projectId ?? []) } }];
      const twice = { id: { notIn: (await db.agreement.findMany({ where: { ...open, toId: otherId, OR: same }, select: { id: true } })).map((a) => a.id) } };
      for (const [side, against] of [['fromId', 'toId'], ['toId', 'fromId']] as const) {
        await db.agreement.updateMany({ where: { [side]: otherId, turnId: otherId, [against]: { not: id }, ...twice }, data: { [side]: id, turnId: id } });
        await db.agreement.updateMany({ where: { [side]: otherId, [against]: { not: id }, ...twice }, data: { [side]: id } });
      }
      await db.helperLink.updateMany({ where: { ownerId: otherId, OR: [{ helperId: null }, { helperId: { not: id } }] }, data: { ownerId: id } });
      await db.helperLink.updateMany({ where: { helperId: otherId, ownerId: { not: id } }, data: { helperId: id } });
      // One public profile for one broker: the kept account's own, else that of the other one (Phase 5.1).
      if ((await db.brokerProfile.count({ where: { userId: id } })) === 0) await db.brokerProfile.updateMany({ where: { userId: otherId }, data: { userId: id } });
      // The shop of a vendor too (Phase 8.1); two shops: what the other one offered comes into the one that stays (Phase 8.2).
      const shop = await db.vendorShop.findUnique({ where: { userId: id }, select: { id: true } });
      if (!shop) {
        await db.vendorShop.updateMany({ where: { userId: otherId }, data: { userId: id } });
        await db.enquiry.updateMany({ where: { toId: otherId, shopId: { not: null } }, data: { toId: id } });
      } else {
        const known = await db.enquiry.findMany({ where: { shopId: shop.id }, select: { fromId: true } });
        await db.enquiry.updateMany({ where: { shop: { userId: otherId }, fromId: { notIn: known.map((e) => e.fromId) } }, data: { shopId: shop.id, toId: id } });
        await db.vendorService.updateMany({ where: { shop: { userId: otherId } }, data: { shopId: shop.id } });
        await db.vendorFile.updateMany({ where: { shop: { userId: otherId } }, data: { shopId: shop.id } });
      }
      // The company of a builder or a developer in the same way (Phase 6.1, 7.1).
      const own = await db.company.findUnique({ where: { ownerId: id }, select: { id: true } });
      if (!own) await db.company.updateMany({ where: { ownerId: otherId }, data: { ownerId: id } });
      else await this.oneCompany(db, own.id, otherId, now);
      // What he asked developers (Phase 7.7); the same asked by both accounts stays with the closed one. Not from himself.
      const askedToo = await db.partnerAsk.findMany({ where: { fromId: id }, select: { projectId: true, companyId: true } });
      const again = askedToo.map((a) => ({ projectId: a.projectId, companyId: a.companyId }));
      await db.partnerAsk.updateMany({ where: { fromId: otherId, company: { ownerId: { not: id } }, NOT: again }, data: { fromId: id } });
      // His tickets (Phase 9.2): he still reads the answers.
      await db.ticket.updateMany({ where: { userId: otherId }, data: { userId: id } });
      // What was said about him before (Phase 9.9); two accounts of one person do not complain about each other.
      await db.complaint.updateMany({ where: { aboutId: otherId, OR: [{ fromId: null }, { fromId: { not: id } }] }, data: { aboutId: id } });
      await db.complaint.updateMany({ where: { fromId: otherId, OR: [{ aboutId: null }, { aboutId: { not: id } }] }, data: { fromId: id } });
      await db.session.updateMany({ where: { userId: otherId, revokedAt: null }, data: { revokedAt: now, revokeReason: 'merged' } });
      await writeAudit(db, [
        memberEntry(admin, 'member.merge', id, { reason, closedId: otherId }),
        memberEntry(admin, 'member.merged', otherId, { reason, keptId: id, from: other.status }),
      ]);
    });
    this.live.tell(otherId, 'session');
    this.live.tell(admin.userId, 'approvals');
  }

  /** Both had a company (Phase 6.4): projects and team go to the one that stays; whoever is in both stands in it once. */
  private async oneCompany(db: Db, id: string, otherOwnerId: string, now: Date): Promise<void> {
    const from = { company: { ownerId: otherOwnerId } };
    await db.project.updateMany({ where: from, data: { companyId: id } });
    await db.land.updateMany({ where: from, data: { companyId: id } });
    // Who asked both to build together stands there once.
    const asked = await db.partnerAsk.findMany({ where: { companyId: id, kind: 'LAND' }, select: { fromId: true } });
    await db.partnerAsk.updateMany({ where: { ...from, NOT: { kind: 'LAND', fromId: { in: asked.map((a) => a.fromId) } } }, data: { companyId: id } });
    const there = await db.companyMember.findMany({ where: { companyId: id, leftAt: null }, select: { emailHash: true } });
    await db.companyMember.updateMany({ where: { ...from, leftAt: null, emailHash: { in: there.map((m) => m.emailHash) } }, data: { leftAt: now } });
    await db.companyMember.updateMany({ where: from, data: { companyId: id } });
  }

  /**
   * Bulk actions of the Members list: not approve (only waiting accounts), suspend, block, or open again
   * (only suspended / blocked ones). An account that is already
   * there, or closed, is left out and counted. A fixed number of database questions, however many accounts are ticked.
   */
  async together(admin: AuthMember, ids: string[], action: TogetherAction, reason: string, days?: number): Promise<DoneTogether> {
    if (action !== 'reject') await this.twoFactor.requireFresh(admin);
    const changed = await this.database.run(actorOf(admin), (db) => {
      if (action === 'reject') return this.rejectTogether(db, admin, ids, reason);
      if (action === 'restore') return this.restoreTogether(db, admin, ids, reason);
      return this.holdTogether(db, admin, ids, action, reason, days);
    });
    for (const id of changed) this.live.tell(id, 'session');
    if (changed.length > 0) this.live.tell(admin.userId, 'approvals');
    return { done: changed.length, skipped: ids.length - changed.length };
  }

  private async rejectTogether(db: Db, admin: AuthMember, ids: string[], reason: string): Promise<string[]> {
    const users = await db.user.updateManyAndReturn({
      where: { id: { in: ids }, role: { in: [...MEMBER_ROLES] }, status: 'PENDING', rejectedAt: null },
      data: { rejectedAt: new Date() },
      select: { id: true },
    });
    await writeAudit(db, users.map((u) => memberEntry(admin, 'member.reject', u.id, { from: 'PENDING', to: 'PENDING', reason })));
    return users.map((u) => u.id);
  }

  private async holdTogether(db: Db, admin: AuthMember, ids: string[], action: 'suspend' | 'block', reason: string, days?: number): Promise<string[]> {
    const to = action === 'suspend' ? 'SUSPENDED' : 'BLOCKED';
    const held = holdData(to, days);
    const changed: string[] = [];
    // Suspend together leaves blocked ones alone: with days they would open by themselves later, by mistake. (Block takes
    // suspended ones too.) On the member's own page Super Admin can still turn a block into a suspension.
    const from: AccountStatus[] = ['PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED', ...(action === 'block' ? (['SUSPENDED'] as const) : [])];
    for (const status of from) {
      const users = await db.user.updateManyAndReturn({
        where: { id: { in: ids }, isHouse: false, role: { in: [...MEMBER_ROLES] }, status },
        // Suspended -> blocked keeps the state from before the first hold.
        data: { ...held, ...(status === 'SUSPENDED' ? {} : { statusBeforeHold: status }) },
        select: { id: true },
      });
      await writeAudit(db, users.map((u) => memberEntry(admin, action === 'suspend' ? 'member.suspend' : 'member.block', u.id, { from: status, to, reason, ...(held.suspendedUntil ? { days } : {}) })));
      changed.push(...users.map((u) => u.id));
    }
    return changed;
  }

  private async restoreTogether(db: Db, admin: AuthMember, ids: string[], reason: string): Promise<string[]> {
    const roles = Prisma.join(MEMBER_ROLES.map((role) => Prisma.sql`${role}::account_role`));
    const opened = await openAgain(db, Prisma.sql`id = ANY(${ids}::uuid[]) AND role IN (${roles})`);
    await writeAudit(db, opened.map((o) => memberEntry(admin, 'member.restore', o.id, { from: o.from, to: o.to, reason })));
    return opened.map((o) => o.id);
  }

  private async member(db: Db, id: string) {
    const user = await db.user.findFirst({
      where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } },
      select: { role: true, status: true, email: true, phoneHash: true },
    });
    if (!user) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
    return user;
  }

  private async oldEmail(db: Db, userId: string, changeId: string) {
    const old = (await oldEmailsOf(db, this.config.hashSecret, userId)).find((e) => e.changeId === changeId);
    if (!old) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
    return old;
  }
}
