import type { DatabaseService, DbActor } from '../database/database.service.js';
import { PROJECT_LINE, projectLine } from '../projects/project-view.js';
import type { Terms } from './agreement-view.js';
import { projectGlimpse } from './project-shares.service.js';
import { type TestPerson, writeTest } from './test-agreements.js';

const SYSTEM: DbActor = { kind: 'system', reason: 'test agreements with vendors' };
const work = (words: string, fee: number, days = 90): Terms => ({ feeKind: 'AMOUNT', fee, days, exclusive: false, words });
/** Of the test builders with two test vendors, one in every state (Phase 6.8), and of the test developers (Phase 8.5). */
const WORKS: { project: string; from: string; to: string; terms: Terms; as: Parameters<typeof writeTest>[3]['as']; other?: number; note?: string }[] = [
  { project: 'Test Shanti Heights', from: 'Test Builder 1', to: 'Test Vendor 1', terms: work('Kitchen and wardrobes in the sample flat, with all material.', 450_000), as: 'ACTIVE' },
  { project: 'Test Shanti Heights', from: 'Test Builder 1', to: 'Test Vendor 2', terms: work('Electric fitting of block B: wires, switches and lights.', 900_000, 180), as: 'COUNTER', other: 1_050_000 },
  { project: 'Test Shanti Villas', from: 'Test Builder 1', to: 'Test Vendor 2', terms: work('Paint outside, two coats, all villas.', 600_000), as: 'ENDED', note: 'The work is done.' },
  { project: 'Test Shanti Villas', from: 'Test Builder 1', to: 'Test Vendor 1', terms: work('Garden and stone path at the gate.', 250_000, 60), as: 'PENDING' },
  { project: 'Test Girnar Square', from: 'Test Builder 2', to: 'Test Vendor 1', terms: work('Glass front of the ground floor.', 800_000), as: 'REJECTED', note: 'I have no time before Diwali.' },
  { project: 'Test Girnar Square', from: 'Test Builder 2', to: 'Test Vendor 2', terms: work('Solar panels on the roof, 20 kW.', 1_200_000), as: 'EXPIRED' },
  { project: 'Test Gir Greens Township', from: 'Test Developer 1', to: 'Test Vendor 2', terms: work('Street lights and the electric line of block A.', 1_400_000, 180), as: 'ACTIVE' },
  { project: 'Test Gir Greens Township', from: 'Test Developer 1', to: 'Test Vendor 3', terms: work('Tiles for the club house and all footpaths.', 750_000), as: 'PENDING' },
  { project: 'Test Kesar Plots', from: 'Test Developer 1', to: 'Test Vendor 1', terms: work('Drawing and wood work of the entrance gate.', 180_000, 30), as: 'COUNTER', other: 210_000 },
  { project: 'Test Girnar Meadows', from: 'Test Developer 2', to: 'Test Vendor 3', terms: work('Solar lights along the road, 24 of them.', 360_000, 60), as: 'ENDED', note: 'The work is done.' },
];

/** What was tried out already stays as it is. */
export async function fillTestWorks(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  const there = await database.run(SYSTEM, (db) => db.agreement.findMany({ where: { isTest: true, kind: 'WORK', project: { deletedAt: null } }, select: { fromId: true, toId: true, project: { select: { name: true } } } }));
  for (const { project: name, from: fromName, to: toName, ...a } of WORKS) {
    const [from, to] = [fromName, toName].map((who) => people.find((p) => p.name === who));
    if (!from || !to || there.some((t) => t.fromId === from.id && t.toId === to.id && t.project?.name === name)) continue;
    await writeTest(database, from, to, a, async (db) => {
      const row = await db.project.findFirst({ where: { name, status: 'LIVE', deletedAt: null, company: { ownerId: from.id } }, include: PROJECT_LINE });
      return row && { data: { kind: 'WORK', projectId: row.id }, about: projectGlimpse(projectLine(secret, row), null, null) };
    });
  }
}
