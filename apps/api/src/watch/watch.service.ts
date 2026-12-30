import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService } from '../database/database.service.js';
import { timeId } from '../common/crypto.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { PerDayService } from '../listings/per-day.service.js';
import { netOf } from '../rate-limit/client-ip.js';
import { AlertsService } from './alerts.service.js';
import { GateService, LEAST, type LimitName, type Limits, MOST } from './gate.service.js';

export interface WatchView {
  /** Alerts nobody has seen yet. */
  waiting: number;
  limits: { now: Limits; defaults: Limits; least: Limits; most: number };
  /** Set under "Listings"; shown here too (P1 "Rate limit: login, listing, inquiry, search"). */
  perDay: { listings: number; enquiries: number };
  /** The connection he sits at: never to be blocked by mistake. */
  own: string | null;
}
export interface BlockedRow {
  id: string;
  net: string;
  reason: string;
  /** null = until he opens it. */
  until: string | null;
  at: string;
  by: string | null;
  state: 'ON' | 'OVER' | 'OPENED';
}

const DAY_MS = 86_400_000;
const refuse = (code: string, status = HttpStatus.BAD_REQUEST) => new HttpException({ statusCode: status, code }, status);
const as = (admin: AuthMember) => ({ kind: 'member' as const, userId: admin.userId, role: admin.role as AccountRole });

/** Super Admin > Aangan control > "Watch" (P1 Security, V5-24; Phase 10.4): the limits and the blocked connections. */
@Injectable()
export class WatchService {
  constructor(
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly gate: GateService,
    private readonly alerts: AlertsService,
    private readonly perDay: PerDayService,
  ) {}

  async view(admin: AuthMember, ip: string): Promise<WatchView> {
    const [waiting, listings, enquiries] = await Promise.all([this.alerts.waiting(admin), this.perDay.most('listings'), this.perDay.most('enquiries')]);
    return { waiting, limits: { now: this.gate.limits(), defaults: this.gate.defaults(), least: LEAST, most: MOST }, perDay: { listings, enquiries }, own: netOf(ip) };
  }

  async changeLimit(admin: AuthMember, what: LimitName, value: number, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    if (value < LEAST[what] || value > MOST) throw refuse('LIMIT_INVALID');
    const now = this.gate.limits();
    if (now[what] !== value) await this.gate.change(by, { ...now, [what]: value });
  }

  async resetLimits(admin: AuthMember, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    await this.gate.change(by, this.gate.defaults());
  }

  blocked(admin: AuthMember, input: ListQuery): Promise<ListPage<BlockedRow>> {
    return this.database.run(as(admin), async (db) => {
      const page = await readListPage(admin.role, input, 'desc', (args) => db.blockedIp.findMany({ ...args, include: { by: { select: { fullName: true } } } }), () => db.blockedIp.count());
      const now = new Date();
      const items = page.items.map((b): BlockedRow => ({ id: b.id, net: b.net, reason: b.reason, until: b.until?.toISOString() ?? null, at: b.createdAt.toISOString(), by: b.by?.fullName ?? null, state: b.until && b.until <= now ? 'OVER' : b.openedAt ? 'OPENED' : 'ON' }));
      return { ...page, items };
    });
  }

  /** `days` missing = until he opens it. */
  async block(admin: AuthMember, address: string, days: number | undefined, reason: string, ownIp: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const net = netOf(address);
    if (net === null) throw refuse('IP_INVALID');
    // His login would go on, but everybody at his office or home would stand outside.
    if (net === netOf(ownIp)) throw refuse('IP_OWN');
    await this.database.run(as(admin), async (db) => {
      const now = new Date();
      // One that ran out makes room for the new one.
      await db.blockedIp.updateMany({ where: { net, openedAt: null, until: { lte: now } }, data: { openedAt: now } });
      const id = timeId();
      const { count } = await db.blockedIp.createMany({ data: { id, net, reason, byId: admin.userId, until: days === undefined ? null : new Date(now.getTime() + days * DAY_MS) }, skipDuplicates: true });
      if (count === 0) throw refuse('IP_ALREADY', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'connection.block', entityType: 'blocked_ip', entityId: id, details: { reason, ...(days === undefined ? {} : { days }) } });
    });
    await this.gate.refresh();
  }

  async open(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(as(admin), async (db) => {
      const { count } = await db.blockedIp.updateMany({ where: { id, openedAt: null }, data: { openedAt: new Date() } });
      if (count === 0) throw refuse('NOT_FOUND', HttpStatus.NOT_FOUND);
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'connection.open', entityType: 'blocked_ip', entityId: id, details: { reason } });
    });
    await this.gate.refresh();
  }
}
