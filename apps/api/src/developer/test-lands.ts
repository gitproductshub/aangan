import type { LandFields, LandPaperState } from '@aangan/validation';
import type { DatabaseService, DbActor } from '../database/database.service.js';
import { sealedLand } from './lands.service.js';

const paper = (state: LandPaperState | null = null, no: string | null = null, on: string | null = null) => ({ state, no, on });
const bare: Omit<LandFields, 'name' | 'place'> = { address: null, surveys: null, size: null, unit: null, pin: null, note: null, papers: { NA: paper(), TP: paper(), PERMIT: paper(), RERA: paper() } };
/** By the end of the account's name; the last one stands on top. The third developer starts with an empty land bank. */
const LANDS: Record<string, LandFields[]> = {
  1: [
    { ...bare, name: 'Test Bilkha land, only seen', place: 'Bilkha' },
    { ...bare, name: 'Test Vanthali corner', place: 'Vanthali', surveys: '88/3', size: 6, unit: 'VIGHA', note: 'The town plan was refused once. Ask again after the new road is marked.', papers: { NA: paper('DONE', 'NA/TEST/031', '2025-02-11'), TP: paper('REFUSED', 'TP 9', '2026-03-04'), PERMIT: paper(), RERA: paper() } },
    { ...bare, name: 'Test Dolatpara field', place: 'Dolatpara', address: 'Behind the industrial area', surveys: '214', size: 18, unit: 'VIGHA', pin: { lat: 21.5489, lng: 70.4632 }, papers: { NA: paper('APPLIED', null, '2026-08-19'), TP: paper(), PERMIT: paper(), RERA: paper() } },
    { ...bare, name: 'Test Khamdhrol township', place: 'Khamdhrol', address: 'Khamdhrol road, after the canal', surveys: '123/1, 123/2, 125', size: 32.5, unit: 'VIGHA', pin: { lat: 21.5304, lng: 70.4755 }, note: 'All papers are here. Plotting can start.', papers: { NA: paper('DONE', 'NA/TEST/778', '2024-11-20'), TP: paper('DONE', 'TP 5, FP 88', '2025-06-02'), PERMIT: paper('DONE', 'DEV/TEST/0142', '2026-01-15'), RERA: paper('DONE', 'PR/GJ/JUNAGADH/TEST/00012', '2026-03-28') } },
  ],
  2: [{ ...bare, name: 'Test Vadal highway land', place: 'Vadal', surveys: '41', size: 4, unit: 'ACRE', papers: { NA: paper('DONE', 'NA/TEST/502', '2025-09-09'), TP: paper('APPLIED'), PERMIT: paper(), RERA: paper() } }],
};

/** The land bank of the test developers (Phase 7.2), written as himself: the database takes it from nobody else. */
export async function fillTestLands(database: DatabaseService, secret: string, accounts: { id: string; name: string; role: string }[]): Promise<void> {
  for (const { id: userId, name, role } of accounts) {
    const lands = role === 'DEVELOPER' ? LANDS[name.split(' ').pop() ?? ''] : undefined;
    if (!lands) continue;
    const himself: DbActor = { kind: 'member', userId, role: 'DEVELOPER' };
    await database.run(himself, async (db) => {
      const company = await db.company.findUnique({ where: { ownerId: userId }, select: { id: true } });
      if (!company || (await db.land.count({ where: { companyId: company.id, deletedAt: null } })) > 0) return;
      for (const land of lands) await db.land.create({ data: { companyId: company.id, ...sealedLand(secret, land) } });
    });
  }
}
