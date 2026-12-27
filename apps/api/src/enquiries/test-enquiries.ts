import type { DatabaseService, DbActor } from '../database/database.service.js';
import type { TestPerson } from '../agreements/test-agreements.js';

const DAY = 24 * 3_600_000;
/** Who asked whom about which property: a new one, one that wants to come, one he has talked to (Phase 5.9); about land also from and to a developer (Phase 7.8). */
const ASKED = [
  { from: 'Test Customer 4', to: 'Test Broker 1', property: 19, as: 'CONTACTED' },
  { from: 'Test Customer 3', to: 'Test Broker 1', property: 16, as: 'VISIT' },
  { from: 'Test Customer 2', to: 'Test Broker 1', property: 16, as: 'NEW' },
  { from: 'Test Customer 3', to: 'Test Developer 1', property: 30, as: 'CONTACTED' },
  { from: 'Test Developer 2', to: 'Test Developer 1', property: 29, as: 'VISIT' },
  { from: 'Test Customer 2', to: 'Test Developer 1', property: 29, as: 'NEW' },
  { from: 'Test Developer 1', to: 'Test Customer 4', property: 6, as: 'NEW' },
] as const;

/** Enquiries of the test accounts. Each step as the member himself; what is there already stays as it is. */
export async function fillTestEnquiries(database: DatabaseService, people: TestPerson[]): Promise<void> {
  const as = (userId: string, name: string): DbActor => ({ kind: 'member', userId, role: name.includes('Broker') ? 'BROKER' : name.includes('Developer') ? 'DEVELOPER' : 'CUSTOMER', market: true });
  for (const { from, to, property, as: state } of ASKED) {
    const who = people.find((p) => p.name === from);
    const owner = people.find((p) => p.name === to);
    if (!who || !owner) continue;
    const listing = await database.run(as(owner.id, to), (db) => db.listing.findFirst({ where: { ownerId: owner.id, status: 'LIVE', deletedAt: null, description: { startsWith: `Test property ${property}.` } }, select: { id: true } }));
    if (!listing) continue;
    const id = await database.run(as(who.id, from), async (db) => {
      if ((await db.enquiry.count({ where: { fromId: who.id, listingId: listing.id } })) > 0) return null;
      const visit = state === 'VISIT' ? { visitAt: new Date(Math.ceil((Date.now() + 2 * DAY) / DAY) * DAY + 5.5 * 3_600_000), visitState: 'ASKED', visitBy: 'FROM' } : {};
      return (await db.enquiry.create({ data: { listingId: listing.id, fromId: who.id, toId: owner.id, ...visit }, select: { id: true } })).id;
    });
    if (id && state === 'CONTACTED') await database.run(as(owner.id, to), (db) => db.enquiry.update({ where: { id }, data: { status: state, openedAt: new Date() } }));
  }
}
