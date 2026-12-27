import { LOCKER, type LockerPaper } from '@aangan/validation';
import { storeSealed } from '../broker/diary/diary-store.js';
import { testPaper } from '../broker/diary/test-diary.js';
import { timeId } from '../common/crypto.js';
import type { DatabaseService, DbActor } from '../database/database.service.js';
import type { FileStorage } from '../storage/storage.types.js';

const PAPERS: Record<string, [LockerPaper, string][]> = {
  'Test Gir Greens Township': [['LAND712', 'Test 7/12, survey number 000, made up'], ['NA', 'Test NA order, made up'], ['TP', 'Test TP map, made up']],
  'Test Girnar Meadows': [['LAND712', 'Test 7/12, survey number 001, made up'], ['NA', 'Test NA order, made up']],
};
/** Who asked for the papers of the first one: one sees them, one waits for Super Admin, one for the developer. */
const ASKED = { 'Test Customer 1': 'OPEN', 'Test Broker 1': 'AGREED', 'Test Customer 2': 'ASKED' } as const;

/** Papers of the test projects and who wants to see them (Phase 7.6), each step by the one who may do it: the database takes it from nobody else. */
export async function fillTestLocker(database: DatabaseService, storage: FileStorage | null, secret: string, accounts: { id: string; name: string; role: string }[], admin: DbActor): Promise<void> {
  if (!storage) return;
  for (const { id: userId, role } of accounts) {
    if (role !== 'DEVELOPER') continue;
    const himself: DbActor = { kind: 'member', userId, role: 'DEVELOPER' };
    const projects = await database.run(himself, (db) => db.project.findMany({ where: { company: { ownerId: userId }, deletedAt: null, name: { in: Object.keys(PAPERS) } }, select: { id: true, name: true, papers: { where: { deletedAt: null }, select: { id: true }, take: 1 } } }));
    for (const { id: projectId, name, papers } of projects) {
      if (papers.length === 0) {
        for (const [paper, line] of PAPERS[name ?? ''] ?? []) {
          const id = timeId();
          const file = testPaper(line);
          await storeSealed(storage, secret, id, [['file', file]]);
          await database.run(himself, (db) => db.lockerFile.create({ data: { id, projectId, paper, kind: 'PDF', bytes: file.length } }));
        }
      }
      if (name !== Object.keys(PAPERS)[0]) continue;
      for (const [who, state] of Object.entries(ASKED)) {
        const person = accounts.find((a) => a.name === who);
        if (person) await ask(database, himself, admin, projectId, person, state);
      }
    }
  }
}

async function ask(database: DatabaseService, developer: DbActor, admin: DbActor, projectId: string, person: { id: string; role: string }, state: (typeof ASKED)[keyof typeof ASKED]): Promise<void> {
  const id = await database.run({ kind: 'member', userId: person.id, role: person.role as 'CUSTOMER' | 'BROKER' }, async (db) => {
    const last = await db.lockerDoor.findFirst({ where: { projectId, userId: person.id, state: { in: ['ASKED', 'AGREED', 'OPEN'] } } });
    // Tried out by hand, or still open: it stays as it is.
    if (last && (last.endsAt === null || last.endsAt > new Date())) return null;
    if (last) await db.lockerDoor.update({ where: { id: last.id }, data: { state: 'CLOSED' } });
    return (await db.lockerDoor.create({ data: { projectId, userId: person.id } })).id;
  });
  if (!id || state === 'ASKED') return;
  await database.run(developer, (db) => db.lockerDoor.update({ where: { id }, data: { state: 'AGREED' } }));
  if (state === 'OPEN') await database.run(admin, (db) => db.lockerDoor.update({ where: { id }, data: { state, endsAt: new Date(Date.now() + LOCKER.days * 86_400_000) } }));
}
