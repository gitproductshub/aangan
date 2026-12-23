import type { StaffRight } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import type { DatabaseService, DbActor } from '../database/database.service.js';
import type { LiveEvents } from '../live/live-events.js';

/**
 * Who decides a member's request (phone number, RERA number): Super Admin, or staff with the right. Staff have no rights of
 * their own in the database (they never see members' rows), so after the route's check the server reads for them.
 */
export const deciderActor = (by: AuthMember, right: StaffRight): DbActor =>
  by.role === 'STAFF' ? { kind: 'system', reason: `staff with ${right}` } : { kind: 'member', userId: by.userId, role: by.role };

/** The open lists of everybody who may decide load again. */
export async function tellDeciders(database: DatabaseService, live: LiveEvents, right: StaffRight): Promise<void> {
  const people = await database.run({ kind: 'system', reason: `who has ${right}` }, (db) =>
    db.user.findMany({
      where: { status: 'ACTIVE', OR: [{ role: 'SUPER_ADMIN' }, { role: 'STAFF', staffRole: { rights: { has: right } } }] },
      select: { id: true },
    }),
  );
  for (const person of people) live.tell(person.id, 'approvals');
}
