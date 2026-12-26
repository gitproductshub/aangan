import type { DatabaseService, DbActor } from '../database/database.service.js';
import type { TestPerson } from '../agreements/test-agreements.js';

const DAY = 24 * 3_600_000;
/** Who asked "Test Broker 1" about which of his properties: a new one, one that wants to come, one he has talked to (Phase 5.9). */
const ASKED = [
  { from: 'Test Customer 4', property: 19, as: 'CONTACTED' },
  { from: 'Test Customer 3', property: 16, as: 'VISIT' },
  { from: 'Test Customer 2', property: 16, as: 'NEW' },
] as const;

/** Enquiries of the test customers. Each step as the member himself; what is there already stays as it is. */
export async function fillTestEnquiries(database: DatabaseService, people: TestPerson[]): Promise<void> {
  const broker = people.find((p) => p.name === 'Test Broker 1');
  if (!broker) return;
  const as = (userId: string, role: 'CUSTOMER' | 'BROKER'): DbActor => ({ kind: 'member', userId, role, market: true });
  for (const { from, property, as: state } of ASKED) {
    const who = people.find((p) => p.name === from);
    const listing = await database.run(as(broker.id, 'BROKER'), (db) => db.listing.findFirst({ where: { ownerId: broker.id, status: 'LIVE', deletedAt: null, description: { startsWith: `Test property ${property}.` } }, select: { id: true } }));
    if (!who || !listing) continue;
    const id = await database.run(as(who.id, 'CUSTOMER'), async (db) => {
      if ((await db.enquiry.count({ where: { fromId: who.id, listingId: listing.id } })) > 0) return null;
      const visit = state === 'VISIT' ? { visitAt: new Date(Math.ceil((Date.now() + 2 * DAY) / DAY) * DAY + 5.5 * 3_600_000), visitState: 'ASKED', visitBy: 'FROM' } : {};
      return (await db.enquiry.create({ data: { listingId: listing.id, fromId: who.id, toId: broker.id, ...visit }, select: { id: true } })).id;
    });
    if (id && state === 'CONTACTED') await database.run(as(broker.id, 'BROKER'), (db) => db.enquiry.update({ where: { id }, data: { status: state, openedAt: new Date() } }));
  }
}
