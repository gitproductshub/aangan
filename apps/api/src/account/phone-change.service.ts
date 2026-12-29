import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { PHONE_CHANGE_DAYS } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import { accountView } from '../auth/account-state.js';
import { AuthError } from '../auth/auth.errors.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, encryptText, keyedHash } from '../common/crypto.js';
import { lateWhere, type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { teamNames, tellDeciders } from './deciders.js';

const DAY_MS = 24 * 60 * 60_000;
/** Members who work with Aangan now: waiting, suspended, blocked and closed accounts cannot ask. */
const MAY_ASK: AccountStatus[] = ['ACTIVE', 'DEMO', 'DEMO_EXPIRED'];
const RIGHT = 'members.phone';

/** What Manage account shows next to the phone number. */
export interface PhoneChangeState {
  /** The new number of the open request (middle hidden), or null. */
  waiting: string | null;
  /** The last request was refused, and nothing was asked since: why. */
  refused: string | null;
  /** Changed less than 90 days ago: from when it can be changed again. */
  nextAt: string | null;
}

export const PHONE_CHANGE_VIEWS = ['waiting', 'decided'] as const;
export type PhoneChangeView = (typeof PHONE_CHANGE_VIEWS)[number];
export interface PhoneChangeRow {
  id: string;
  fullName: string;
  role: AccountRole;
  status: AccountStatus;
  city: string | null;
  /** Always in full for Super Admin (owner rule 24/12/2026); short for staff, who ask for it with "Show number" (owner, 29/12/2026). */
  oldPhone: string;
  newPhone: string;
  askedAt: string;
  /** Another account has the new number: cannot be approved. */
  otherAccount: boolean;
  /** null = still open. */
  approved: boolean | null;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string | null;
}

/** "Show number" of a waiting change. */
export interface PhoneNumbers {
  oldPhone: string;
  newPhone: string;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/^\+91/, '');
  return digits.length === 10 ? `+91 ${digits.slice(0, 2)}••••${digits.slice(6)}` : '+91 ••••';
}
export const fullPhone = (phone: string) => phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');

/**
 * Another phone number for an account (owner, 18 Dec 2026; Phase 2.5): the member asks, Super Admin or staff with the right
 * "members.phone" decides, once in 90 days. The old number stays "used" for the one-demo rule (V5-21). A code to the new
 * number comes with the SMS provider.
 */
@Injectable()
export class PhoneChangeService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  async state(db: Db, userId: string): Promise<PhoneChangeState> {
    const last = await db.phoneChange.findFirst({ where: { userId, status: { not: 'CANCELLED' } }, orderBy: { id: 'desc' } });
    const nextAt = await this.nextAt(db, userId);
    return {
      waiting: last?.status === 'WAITING' ? maskPhone(this.open(last.newPhoneEncrypted)) : null,
      refused: last?.status === 'REFUSED' ? last.reason : null,
      nextAt: nextAt?.toISOString() ?? null,
    };
  }

  /** Never says whether another account has the number; the person who decides sees it. */
  async ask(member: AuthMember, phone: string): Promise<void> {
    if (!MAY_ASK.includes(member.status)) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
    const full = `+91${phone}`;
    const newPhoneHash = this.hash(full);
    await this.database.run(actorOf(member), async (db) => {
      await lock(db, `phone-ask:${member.userId}`);
      const user = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { phoneHash: true, phoneEncrypted: true } });
      if (!user.phoneEncrypted) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
      if (user.phoneHash === newPhoneHash) throw new AuthError('PHONE_SAME', HttpStatus.CONFLICT);
      if (await this.nextAt(db, member.userId)) throw new AuthError('PHONE_CHANGE_TOO_SOON', HttpStatus.CONFLICT);
      if ((await db.phoneChange.count({ where: { userId: member.userId, status: 'WAITING' } })) > 0) throw new AuthError('PHONE_CHANGE_WAITING', HttpStatus.CONFLICT);
      await db.phoneChange.create({
        data: { userId: member.userId, oldPhoneEncrypted: user.phoneEncrypted, newPhoneHash, newPhoneEncrypted: encryptText(this.config.hashSecret, 'phone', full) },
      });
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'account.phone_ask', entityType: 'user', entityId: member.userId });
    });
    await tellDeciders(this.database, this.live, RIGHT);
  }

  async takeBack(member: AuthMember): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      const taken = await db.phoneChange.updateMany({ where: { userId: member.userId, status: 'WAITING' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
      if (taken.count === 0) throw new AuthError('PHONE_CHANGE_GONE', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'account.phone_ask_back', entityType: 'user', entityId: member.userId });
    });
    await tellDeciders(this.database, this.live, RIGHT);
  }

  /** Waiting: the longest waiting first. Decided: the newest first. */
  async list(by: AuthMember, input: ListQuery & { view?: PhoneChangeView; only?: string; late?: '1' }): Promise<ListPage<PhoneChangeRow>> {
    const waiting = input.view !== 'decided';
    const where = waiting ? { ...(input.only ? { id: input.only } : {}), ...lateWhere(input.late), status: 'WAITING', user: { status: { not: 'CLOSED' as const } } } : { status: { in: ['APPROVED', 'REFUSED'] } };
    const now = new Date();
    return this.database.run(actorOf(by), async (db) => {
      const page = await readListPage(
        by.role,
        input,
        waiting ? 'asc' : 'desc',
        ({ where: from, ...rest }) =>
          db.phoneChange.findMany({
            where: { AND: [where, from] },
            ...rest,
            include: { user: { select: { fullName: true, role: true, status: true, city: true, demoEndsAt: true, demoStartedAt: true, createdAt: true } } },
          }),
        () => db.phoneChange.count({ where }),
      );
      const taken = waiting ? await db.user.findMany({ where: { phoneHash: { in: page.items.map((r) => r.newPhoneHash) } }, select: { phoneHash: true } }) : [];
      const deciders = await teamNames(db, page.items.map((r) => r.decidedBy));
      const show = by.role === 'SUPER_ADMIN' ? fullPhone : maskPhone;
      return {
        ...page,
        items: page.items.map((r) => ({
          id: r.id,
          fullName: r.user.fullName,
          role: r.user.role,
          status: accountView(r.user.status, r.user.demoEndsAt, r.user.demoStartedAt ?? r.user.createdAt, now).status,
          city: r.user.city,
          oldPhone: show(this.open(r.oldPhoneEncrypted)),
          newPhone: show(this.open(r.newPhoneEncrypted)),
          askedAt: r.createdAt.toISOString(),
          otherAccount: taken.some((u) => u.phoneHash === r.newPhoneHash),
          approved: waiting ? null : r.status === 'APPROVED',
          decidedAt: r.decidedAt?.toISOString() ?? null,
          decidedBy: deciders.get(r.decidedBy) ?? null,
          reason: r.reason,
        })),
      };
    });
  }

  /** "Show number": both numbers in full, to call them; who asked is written down. */
  numbers(by: AuthMember, id: string): Promise<PhoneNumbers> {
    return this.database.run(actorOf(by), async (db) => {
      const change = await db.phoneChange.findUnique({ where: { id } });
      if (!change) throw new AuthError('PHONE_CHANGE_GONE', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: 'member.phone_show', entityType: 'user', entityId: change.userId });
      return { oldPhone: fullPhone(this.open(change.oldPhoneEncrypted)), newPhone: fullPhone(this.open(change.newPhoneEncrypted)) };
    });
  }

  async approve(by: AuthMember, id: string): Promise<void> {
    const userId = await this.database.run(actorOf(by), async (db) => {
      const change = await db.phoneChange.findUnique({ where: { id } });
      if (!change) throw new AuthError('PHONE_CHANGE_GONE', HttpStatus.CONFLICT);
      // The same lock as registration, so nobody takes the number in this very moment.
      await lock(db, `register-phone:${change.newPhoneHash}`);
      const done = await db.phoneChange.updateMany({
        where: { id, status: 'WAITING', user: { status: { not: 'CLOSED' } } },
        data: { status: 'APPROVED', decidedBy: by.userId, decidedAt: new Date() },
      });
      if (done.count === 0) throw new AuthError('PHONE_CHANGE_GONE', HttpStatus.CONFLICT);
      if ((await db.user.count({ where: { phoneHash: change.newPhoneHash } })) > 0) throw new AuthError('PHONE_TAKEN', HttpStatus.CONFLICT);
      const user = await db.user.findUniqueOrThrow({ where: { id: change.userId }, select: { phoneHash: true } });
      // The old number stays used: a new account with it gets no second free demo (V5-21).
      if (user.phoneHash && (await db.demoGrant.count({ where: { userId: change.userId, phoneHash: user.phoneHash } })) === 0) {
        await db.demoGrant.create({ data: { userId: change.userId, phoneHash: user.phoneHash, emailHash: '', deviceHash: null } });
      }
      await db.user.update({ where: { id: change.userId }, data: { phoneHash: change.newPhoneHash, phoneEncrypted: change.newPhoneEncrypted, phoneVerifiedAt: null } });
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: 'member.phone_change', entityType: 'user', entityId: change.userId });
      return change.userId;
    });
    await this.decided(userId);
  }

  async refuse(by: AuthMember, id: string, reason: string): Promise<void> {
    const userId = await this.database.run(actorOf(by), async (db) => {
      const done = await db.phoneChange.updateMany({ where: { id, status: 'WAITING' }, data: { status: 'REFUSED', reason, decidedBy: by.userId, decidedAt: new Date() } });
      if (done.count === 0) throw new AuthError('PHONE_CHANGE_GONE', HttpStatus.CONFLICT);
      const change = await db.phoneChange.findUniqueOrThrow({ where: { id }, select: { userId: true } });
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: 'member.phone_refuse', entityType: 'user', entityId: change.userId, details: { reason } });
      return change.userId;
    });
    await this.decided(userId);
  }

  private async decided(userId: string): Promise<void> {
    this.live.tell(userId, 'account');
    await tellDeciders(this.database, this.live, RIGHT);
  }

  private async nextAt(db: Db, userId: string): Promise<Date | null> {
    const last = await db.phoneChange.findFirst({ where: { userId, status: 'APPROVED' }, orderBy: { decidedAt: 'desc' }, select: { decidedAt: true } });
    const next = last?.decidedAt ? new Date(last.decidedAt.getTime() + PHONE_CHANGE_DAYS * DAY_MS) : null;
    return next && next > new Date() ? next : null;
  }

  private readonly hash = (phone: string) => keyedHash(this.config.hashSecret, 'phone', phone);
  private readonly open = (sealed: string) => decryptText(this.config.hashSecret, 'phone', sealed) ?? '';
}

async function lock(db: Db, key: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
