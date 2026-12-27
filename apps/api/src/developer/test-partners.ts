import type { DatabaseService, DbActor } from '../database/database.service.js';
import { type PartnerDetails, sealedAsk } from './partners.service.js';

const GREENS = 'Test Gir Greens Township';
const DEVELOPER = 'Test Developer 1';
const ASKED: Record<string, { kind: 'INVEST' | 'LAND'; details: PartnerDetails }> = {
  'Test Customer 3': { kind: 'INVEST', details: { words: 'I want to put money into this township. Please tell me how it works.', amount: 2_500_000 } },
  'Test Broker 2': { kind: 'INVEST', details: { words: null, amount: null } },
  'Test Customer 4': { kind: 'LAND', details: { words: 'Road on two sides. I look for a partner to build plots on it.', place: 'Test Khamdhrol road', size: 6, unit: 'VIGHA' } },
};

/** Two who want to invest in the test township and one with land (Phase 7.7), each as the member himself. Who asked before stays as it is. */
export async function fillTestPartners(database: DatabaseService, secret: string, accounts: { id: string; name: string; role: string }[]): Promise<void> {
  const developer = accounts.find((a) => a.name === DEVELOPER);
  if (!developer) return;
  const himself: DbActor = { kind: 'member', userId: developer.id, role: 'DEVELOPER' };
  const project = await database.run(himself, (db) => db.project.findFirst({ where: { company: { ownerId: developer.id }, name: GREENS, status: 'LIVE', deletedAt: null }, select: { id: true, companyId: true } }));
  if (!project) return;
  for (const [name, { kind, details }] of Object.entries(ASKED)) {
    const who = accounts.find((a) => a.name === name);
    if (!who) continue;
    await database.run({ kind: 'member', userId: who.id, role: who.role as 'CUSTOMER' | 'BROKER' }, async (db) => {
      if ((await db.partnerAsk.count({ where: { fromId: who.id, kind, companyId: project.companyId } })) > 0) return;
      await db.partnerAsk.create({ data: { kind, companyId: project.companyId, projectId: kind === 'INVEST' ? project.id : null, fromId: who.id, detailsEncrypted: sealedAsk(secret, details) } });
    });
  }
}
