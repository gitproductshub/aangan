import { HttpStatus, Injectable } from '@nestjs/common';
import type { ReportReason } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService } from '../database/database.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { today } from '../listings/per-day.service.js';
import { marketOf, openTo } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';

/** One member never needs more in a day; more is somebody who plays with it. */
const MOST_A_DAY = 10;
const SYSTEM = { kind: 'system', reason: 'who hears of a report' } as const;

/** "Something is wrong with this property" (Common p3 "Fake listing report", V3-7; Phase 3.8): it goes into the queue of the complaints and to Super Admin, never to the owner. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  async report(member: AuthMember, listingId: string, reason: ReportReason, note: string | null): Promise<void> {
    mayAdd(member);
    const now = new Date();
    const mine = { fromId: member.userId };
    await this.database.run(marketOf(member), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reports:${member.userId}`}, 0))`;
      const listing = await db.listing.findFirst({ where: { id: listingId, ...openTo(member, now) }, select: { ownerId: true, status: true } });
      if (!listing) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      if (listing.ownerId === member.userId || listing.status !== 'LIVE') throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      if (await db.listingReport.findFirst({ where: { listingId, ...mine }, select: { id: true } })) throw refuse('REPORTED_ALREADY', HttpStatus.CONFLICT);
      if ((await db.listingReport.count({ where: { ...mine, createdAt: { gte: today(now) } } })) >= MOST_A_DAY) throw refuse('REPORT_DAY_FULL', HttpStatus.CONFLICT);
      await db.listingReport.create({ data: { listingId, ...mine, reason, note } });
    });
    // Super Admin, and who works on complaints (Phase 9.9); test and real apart.
    const admins = await this.database.run(SYSTEM, async (db) => {
      const { isTest } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { isTest: true } });
      return db.user.findMany({ where: { status: 'ACTIVE', isTest, OR: [{ role: 'SUPER_ADMIN' }, { role: 'STAFF', staffRole: { rights: { has: 'complaints.work' } } }] }, select: { id: true } });
    });
    for (const admin of admins) this.live.tell(admin.id, 'approvals');
  }
}
