import type { DatabaseService, DbActor } from '../database/database.service.js';
import { PROJECT_LINE, projectLine } from '../projects/project-view.js';
import type { Terms } from './agreement-view.js';
import { lowest, projectGlimpse } from './project-shares.service.js';
import { type TestPerson, writeTest } from './test-agreements.js';

const SYSTEM: DbActor = { kind: 'system', reason: 'test agreements of builders and developers' };
const two: Terms = { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: null };
/** Of the test builders and developers, one in every state (Phase 6.6, 7.10): the whole project, some units of it, new terms, said no to, no answer, over. `units` = so many free ones of the block. */
const SHARES: { project: string; from: string; to: string; units?: [block: string, many: number]; terms: Terms; as: Parameters<typeof writeTest>[3]['as']; other?: number }[] = [
  { project: 'Test Shanti Villas', from: 'Test Builder 1', to: 'Test Broker 1', terms: { ...two, days: 30 }, as: 'ENDED' },
  { project: 'Test Shanti Villas', from: 'Test Builder 1', to: 'Test Broker 3', terms: { ...two, fee: 1 }, as: 'REJECTED' },
  { project: 'Test Shanti Villas', from: 'Test Builder 1', to: 'Test Broker 2', terms: { ...two, feeKind: 'AMOUNT', fee: 100_000 }, as: 'COUNTER', other: 150_000 },
  { project: 'Test Shanti Heights', from: 'Test Builder 1', to: 'Test Broker 1', terms: { ...two, words: 'The commission is paid when the booking amount has come.' }, as: 'ACTIVE' },
  { project: 'Test Shanti Heights', from: 'Test Builder 1', to: 'Test Broker 2', units: ['B', 4], terms: { ...two, feeKind: 'AMOUNT', fee: 75_000 }, as: 'ACTIVE' },
  { project: 'Test Shanti Heights', from: 'Test Builder 1', to: 'Test Broker 3', units: ['S', 2], terms: { ...two, fee: 1.5 }, as: 'PENDING' },
  { project: 'Test Girnar Square', from: 'Test Builder 2', to: 'Test Broker 2', terms: two, as: 'EXPIRED' },
  { project: 'Test Girnar Square', from: 'Test Builder 2', to: 'Test Broker 1', units: ['G', 5], terms: { ...two, feeKind: 'AMOUNT', fee: 50_000, days: 60 }, as: 'PENDING' },
  // Of the developers (Phase 7.10): the whole township, some plots of it, and a second project; one more waits, one was said no to, one is over.
  { project: 'Test Gir Greens Township', from: 'Test Developer 1', to: 'Test Broker 1', terms: { ...two, words: 'The commission is paid when the sale deed is done.' }, as: 'ACTIVE' },
  { project: 'Test Gir Greens Township', from: 'Test Developer 1', to: 'Test Broker 2', units: ['B', 5], terms: { ...two, feeKind: 'AMOUNT', fee: 60_000 }, as: 'ACTIVE' },
  { project: 'Test Gir Greens Township', from: 'Test Developer 1', to: 'Test Broker 3', units: ['C', 3], terms: { ...two, fee: 1.5 }, as: 'PENDING' },
  { project: 'Test Kesar Plots', from: 'Test Developer 1', to: 'Test Broker 1', terms: { ...two, days: 30 }, as: 'ENDED' },
  { project: 'Test Kesar Plots', from: 'Test Developer 1', to: 'Test Broker 3', terms: { ...two, fee: 1 }, as: 'REJECTED' },
  { project: 'Test Kesar Plots', from: 'Test Developer 1', to: 'Test Broker 2', terms: { ...two, feeKind: 'AMOUNT', fee: 30_000 }, as: 'COUNTER', other: 45_000 },
  { project: 'Test Girnar Meadows', from: 'Test Developer 2', to: 'Test Broker 2', terms: two, as: 'EXPIRED' },
];

/** What was tried out already stays as it is. */
export async function fillTestShares(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  const there = await database.run(SYSTEM, (db) => db.agreement.findMany({ where: { isTest: true, project: { deletedAt: null } }, select: { fromId: true, toId: true, project: { select: { name: true } } } }));
  for (const { project: name, from: fromName, to: toName, units, ...a } of SHARES) {
    const [from, to] = [fromName, toName].map((who) => people.find((p) => p.name === who));
    if (!from || !to || there.some((t) => t.fromId === from.id && t.toId === to.id && t.project?.name === name)) continue;
    await writeTest(database, from, to, a, async (db) => {
      const row = await db.project.findFirst({ where: { name, status: 'LIVE', deletedAt: null, company: { ownerId: from.id } }, include: PROJECT_LINE });
      if (!row) return null;
      const free = await db.projectUnit.findMany({ where: { projectId: row.id, status: 'AVAILABLE', deletedAt: null, ...(units ? { name: { startsWith: `${units[0]}-` } } : {}) }, orderBy: { id: 'asc' }, ...(units ? { take: units[1] } : {}) });
      return {
        data: { kind: 'PROJECT', projectId: row.id },
        about: projectGlimpse(projectLine(secret, row), lowest(free.map((u) => ({ price: u.price === null ? null : Number(u.price) }))), units ? free.map((u) => u.name) : null),
        after: async (agreementId) => units && db.agreementUnit.createMany({ data: free.map((u) => ({ agreementId, unitId: u.id })) }),
      };
    });
  }
}
