import { Injectable } from '@nestjs/common';
import type { StaffRight } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { OPEN_COMPLAINT } from '../complaints/complaints.service.js';
import { OPEN_PAIR, POOR } from '../listings/listing-checks.service.js';
import { NO_COMPLAINT } from '../tickets/team-tickets.service.js';

/** How many wait behind each page of the staff panel. Not there = the right for it is missing. */
export interface StaffNumbers {
  phones?: number;
  rera?: number;
  shops?: number;
  tickets?: number;
  listings?: number;
  /** Pairs that look the same, and properties with poor photos. */
  checks?: number;
  complaints?: number;
  /** Members to call: a promised day, and free days that end. */
  followUp?: number;
}

const open = { status: { not: 'CLOSED' as const } };
/** Each number with the right that opens it; the database counts only what this person may see. */
const COUNTS: Record<keyof StaffNumbers, { right: StaffRight; count: (db: Db, by: AuthMember) => Promise<number> }> = {
  phones: { right: 'members.phone', count: (db) => db.phoneChange.count({ where: { status: 'WAITING', user: open } }) },
  rera: { right: 'verify.rera', count: (db) => db.reraNumber.count({ where: { kind: 'RERA', status: 'WAITING', user: open } }) },
  shops: { right: 'verify.vendor', count: (db) => db.reraNumber.count({ where: { kind: 'SHOP', status: 'WAITING', user: open } }) },
  listings: { right: 'listings.approve', count: (db) => db.listing.count({ where: { status: 'WAITING', deletedAt: null, owner: open } }) },
  checks: { right: 'listings.check', count: async (db) => (await db.listingDouble.count({ where: OPEN_PAIR })) + (await db.listing.count({ where: POOR })) },
  complaints: { right: 'complaints.work', count: (db) => db.complaint.count({ where: OPEN_COMPLAINT }) },
  followUp: { right: 'outreach.work', count: async (db) => (await db.$queryRaw<{ n: number }[]>`SELECT count(DISTINCT f.id)::int AS n FROM unnest(ARRAY['TODAY', 'ENDING']) AS l(list), app_follow_up(l.list, false) f`)[0]?.n ?? 0 },
  // What waits for this person: nobody's and his own, where the next word is ours.
  tickets: { right: 'tickets.work', count: (db, by) => db.ticket.count({ where: { ...NO_COMPLAINT, status: { in: ['NEW', 'OPEN'] }, OR: [{ assignedTo: null }, { assignedTo: by.userId }] } }) },
};

/** Home of the staff panel (Part 9). */
@Injectable()
export class StaffHomeService {
  constructor(private readonly database: DatabaseService) {}

  numbers(by: AuthMember): Promise<StaffNumbers> {
    return this.database.run(actorOf(by), async (db) => {
      const numbers: StaffNumbers = {};
      for (const key of Object.keys(COUNTS) as (keyof StaffNumbers)[]) if (by.rights.includes(COUNTS[key].right)) numbers[key] = await COUNTS[key].count(db, by);
      return numbers;
    });
  }
}
