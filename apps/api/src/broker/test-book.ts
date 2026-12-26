import { visitAt } from '@aangan/validation';
import type { Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type CustomerInput, sealedCustomer, sealWords } from './broker-book.js';

const DAY = 24 * 3_600_000;
const FLAT = '01992000-0000-7000-8000-000000000101';
const HOUSE = '01992000-0000-7000-8000-000000000102';
const SHOP = '01992000-0000-7000-8000-000000000107';
/** So many days from now, at this hour in India. */
const on = (days: number, hour: number) => new Date(visitAt(new Date(Date.now() + days * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10), hour));

interface TestCustomer extends CustomerInput {
  status?: 'NEW' | 'CONTACTED' | 'CLOSED';
  /** Days from now; past = late. */
  call?: { in: number; about?: string };
  notes?: string[];
  /** `place` or one of his own Live properties. */
  visits?: { in: number; hour: number; place?: string; state?: 'DONE' | 'OFF' }[];
}
const looks = { typeId: null, areaText: null, bhk: null, max: null };
/** Of "Test Broker 1": every state a customer can be in. The numbers are ones that nobody can have. */
const CUSTOMERS: TestCustomer[] = [
  { name: 'Test Buyer One', phone: '0000000201', purpose: 'SELL', typeId: FLAT, areaText: 'Zanzarda Road', bhk: 3, max: 5_000_000, status: 'CONTACTED', call: { in: -2, about: 'Loan papers' }, notes: ['Wants a flat with a lift.', 'Family of five, ready to move.'], visits: [{ in: -3, hour: 11, state: 'DONE' }, { in: 1, hour: 11 }] },
  { name: 'Test Tenant Two', phone: '0000000202', purpose: 'RENT', typeId: FLAT, areaText: 'Moti Baug', bhk: 2, max: 15_000, call: { in: 0, about: 'Which floor' } },
  { name: 'Test Buyer Three', phone: '0000000203', purpose: 'SELL', typeId: HOUSE, areaText: 'Joshipura', bhk: 4, max: 9_000_000, status: 'CONTACTED', call: { in: 3 }, notes: ['Looks for a corner house.'], visits: [{ in: 2, hour: 17, place: 'House near the old gate, Joshipura' }, { in: -1, hour: 10, state: 'OFF', place: 'Bungalow at Girnar Road' }] },
  { ...looks, name: 'Test Caller Four', phone: null, purpose: 'SELL' },
  { ...looks, name: 'Test Buyer Five', phone: '0000000205', purpose: 'RENT', typeId: SHOP, max: 20_000, status: 'CLOSED', notes: ['Took a shop somewhere else.'] },
];

/** The private book of a test broker (owner, 25/12/2026: everything that is built can be tried). Written by himself: the database takes it from nobody else. */
export async function fillTestBook(db: Db, secret: string, brokerId: string): Promise<void> {
  if ((await db.brokerCustomer.count({ where: { brokerId, deletedAt: null } })) > 0) return;
  const own = await db.listing.findFirst({ where: { ownerId: brokerId, status: 'LIVE', deletedAt: null }, orderBy: { id: 'asc' }, select: { id: true } });
  // The last one first: the newest customer stands on top.
  for (const { status, call, notes = [], visits = [], ...input } of [...CUSTOMERS].reverse()) {
    const customer: Prisma.BrokerCustomerUncheckedCreateInput = { brokerId, status, ...sealedCustomer(secret, input), callAt: call && on(call.in, 12), callAboutEncrypted: call?.about && sealWords(secret, call.about) };
    const { id } = await db.brokerCustomer.create({ data: customer, select: { id: true } });
    for (const text of notes) await db.brokerCustomerNote.create({ data: { brokerId, customerId: id, textEncrypted: sealWords(secret, text) } });
    for (const { in: days, hour, place, state } of visits) await db.brokerVisit.create({ data: { brokerId, customerId: id, at: on(days, hour), state, ...(place || !own ? { placeEncrypted: sealWords(secret, place ?? 'Test place') } : { listingId: own.id }) } });
  }
}
