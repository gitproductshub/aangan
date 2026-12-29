import { Injectable } from '@nestjs/common';
import type { StaffRight } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService, type Db } from '../database/database.service.js';

/** How many wait behind each page of the staff panel. Not there = the right for it is missing. */
export interface StaffNumbers {
  phones?: number;
  rera?: number;
  shops?: number;
  tickets?: number;
  listings?: number;
}

const open = { status: { not: 'CLOSED' as const } };
/** Each number with the right that opens it; the database counts only what this person may see. */
const COUNTS: Record<keyof StaffNumbers, { right: StaffRight; count: (db: Db, by: AuthMember) => Promise<number> }> = {
  phones: { right: 'members.phone', count: (db) => db.phoneChange.count({ where: { status: 'WAITING', user: open } }) },
  rera: { right: 'verify.rera', count: (db) => db.reraNumber.count({ where: { kind: 'RERA', status: 'WAITING', user: open } }) },
  shops: { right: 'verify.vendor', count: (db) => db.reraNumber.count({ where: { kind: 'SHOP', status: 'WAITING', user: open } }) },
  listings: { right: 'listings.approve', count: (db) => db.listing.count({ where: { status: 'WAITING', deletedAt: null, owner: open } }) },
  // What waits for this person: nobody's and his own, where the next word is ours.
  tickets: { right: 'tickets.work', count: (db, by) => db.ticket.count({ where: { status: { in: ['NEW', 'OPEN'] }, OR: [{ assignedTo: null }, { assignedTo: by.userId }] } }) },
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
