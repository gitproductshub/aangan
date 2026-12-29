import type { StaffRight } from '@aangan/validation';
import type { DatabaseService, Db } from '../database/database.service.js';
import type { LiveEvents } from '../live/live-events.js';

/**
 * Who decides a member's request (phone number, RERA number, shop): Super Admin, or staff with the right. Since Phase 9.1 staff read
 * and write as themselves: the database opens a row only for the right of their role, and test staff only the rows of test members.
 */
export async function tellDeciders(database: DatabaseService, live: LiveEvents, right: StaffRight): Promise<void> {
  const people = await database.run({ kind: 'system', reason: `who has ${right}` }, (db) =>
    db.user.findMany({
      where: { status: 'ACTIVE', OR: [{ role: 'SUPER_ADMIN' }, { role: 'STAFF', staffRole: { rights: { has: right } } }] },
      select: { id: true },
    }),
  );
  for (const person of people) live.tell(person.id, 'approvals');
}

/** Names of the people of Aangan by their id ("decided by ..."): the accounts themselves stay closed to staff. */
export async function teamNames(db: Db, ids: (string | null)[]): Promise<Map<string | null, string>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await db.$queryRaw<{ id: string; name: string }[]>`SELECT id::text, name FROM app_team_names(${wanted}::uuid[])`;
  return new Map(rows.map((r) => [r.id, r.name]));
}
