import type { MoneyFor, MoneyWay, ProjectWorks } from '@aangan/validation';
import type { DatabaseService, DbActor } from '../database/database.service.js';
import { sealedMoney, sealedPlan } from './project-work.service.js';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
/** By the name of the test project. Said before = days ago and percent; money = way, what for, rupees, days ago, note. */
const WORK: Record<string, { said: [number, number][]; works: ProjectWorks; plan?: number; money: [MoneyWay, MoneyFor, number, number, string | null][] }> = {
  'Test Gir Greens Township': {
    said: [[210, 15], [120, 35], [60, 45], [4, 60]],
    works: { LEVEL: 'DONE', ROADS: 'DONE', DRAINS: 'NOW', WATER: 'NOW', POWER: 'TODO', WALL: 'DONE', BASE: 'NOW', FRAME: 'TODO', BRICKS: 'TODO', FINISH: 'TODO', GARDEN: 'TODO' },
    plan: 185_000_000,
    money: [
      ['OUT', 'LAND', 62_000_000, 230, 'Khamdhrol land, sale deed'], ['IN', 'OWN', 50_000_000, 230, null], ['IN', 'PARTNER', 25_000_000, 220, 'Test partner'], ['OUT', 'PAPERS', 1_850_000, 200, 'NA and town plan'], ['OUT', 'WORK', 14_200_000, 130, 'Roads, first part'],
      ['IN', 'BUYERS', 31_500_000, 110, 'Bookings of row A'], ['OUT', 'MATERIAL', 9_400_000, 80, null], ['OUT', 'LABOUR', 3_650_000, 60, null], ['OUT', 'ADS', 420_000, 40, 'Boards on the ring road'], ['IN', 'BUYERS', 12_750_000, 12, 'Bookings of row B'], ['OUT', 'WORK', 6_100_000, 5, 'Wall and gate'],
    ],
  },
  'Test Kesar Plots': { said: [[90, 80], [20, 100]], works: { LEVEL: 'DONE', ROADS: 'DONE', DRAINS: 'DONE', WATER: 'DONE', POWER: 'DONE', WALL: 'DONE' }, plan: 42_000_000, money: [['OUT', 'LAND', 26_000_000, 300, null], ['OUT', 'WORK', 9_800_000, 120, null], ['IN', 'BUYERS', 58_400_000, 25, null]] },
  'Test Girnar Meadows': { said: [[30, 40]], works: { BASE: 'DONE', FRAME: 'NOW' }, money: [] },
};

/** How far the test projects are, and their money (Phase 7.5), written as the developer himself: the database takes it from nobody else. */
export async function fillTestWork(database: DatabaseService, secret: string, accounts: { id: string; role: string }[]): Promise<void> {
  for (const { id: userId, role } of accounts) {
    if (role !== 'DEVELOPER') continue;
    const himself: DbActor = { kind: 'member', userId, role: 'DEVELOPER' };
    await database.run(himself, async (db) => {
      const projects = await db.project.findMany({ where: { company: { ownerId: userId }, deletedAt: null, name: { in: Object.keys(WORK) }, progress: { none: {} }, money: { none: {} } }, select: { id: true, name: true } });
      for (const { id: projectId, name } of projects) {
        const { said, works, plan, money } = WORK[name ?? ''] ?? { said: [], works: {}, money: [] };
        await db.projectProgress.createMany({ data: said.map(([days, percent], i) => ({ projectId, day: new Date(ago(days)), percent, works: i === said.length - 1 ? works : {} })) });
        if (plan) await db.projectMoney.create({ data: { projectId, way: 'PLAN', detailsEncrypted: sealedPlan(secret, plan) } });
        for (const [way, what, amount, days, note] of money) await db.projectMoney.create({ data: { projectId, way, detailsEncrypted: sealedMoney(secret, { what, amount, day: ago(days), note }) } });
      }
    });
  }
}
