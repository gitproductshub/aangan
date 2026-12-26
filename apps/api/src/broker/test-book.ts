import { indiaDay } from '../common/india-day.js';
import { type DealStage, visitAt } from '@aangan/validation';
import { askedKeys } from '../common/search-keys.js';
import type { Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type CustomerInput, sealedCustomer, sealWords } from './broker-book.js';
import { type DealInput, sealedDeal } from './deals.service.js';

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

interface TestDeal extends Omit<DealInput, 'customerId' | 'listingId'> {
  stage: DealStage;
  /** Days it stands there. */
  since: number;
  /** One of his own Live properties. */
  own?: boolean;
  /** Commission that came: how much, so many days ago. */
  paid?: [number, number][];
}
const bare = { place: null, note: null, feeKind: null, fee: null } as const;
/** One in every stage; done ones with all, a part and nothing of the commission. */
const DEALS: TestDeal[] = [
  { ...bare, kind: 'BUY', name: 'Test Buyer One', amount: 4_500_000, feeKind: 'PERCENT', fee: 1, own: true, stage: 'PRICE', since: 2, note: 'Asks for 44 lakh.' },
  { ...bare, kind: 'RENT', name: 'Test Tenant Two', place: 'Flat at Moti Baug', amount: 14_000, feeKind: 'MONTHS', fee: 1, stage: 'SHOWN', since: 1 },
  { ...bare, kind: 'BUY', name: 'Test Buyer Three', place: 'House near the old gate, Joshipura', amount: 8_500_000, stage: 'TALK', since: 0 },
  { ...bare, kind: 'SELL', name: 'Test Owner A', place: 'Plot at Bypass', amount: 3_200_000, feeKind: 'PERCENT', fee: 2, stage: 'TOKEN', since: 5 },
  { ...bare, kind: 'SELL', name: 'Test Owner B', place: 'Shop at M G Road', amount: 6_000_000, feeKind: 'AMOUNT', fee: 75_000, stage: 'PAPERS', since: 9 },
  { ...bare, kind: 'BUY', name: 'Test Buyer Six', place: 'Flat at Zanzarda Road', amount: 3_800_000, feeKind: 'PERCENT', fee: 1, stage: 'DONE', since: 12, paid: [[20_000, 10]] },
  { ...bare, kind: 'RENT', name: 'Test Tenant Seven', place: 'Office at Kalwa Chowk', amount: 22_000, feeKind: 'MONTHS', fee: 1, stage: 'DONE', since: 20, paid: [[22_000, 18]] },
  { ...bare, kind: 'SELL', name: 'Test Owner C', place: 'Bungalow at Girnar Road', amount: 12_500_000, feeKind: 'PERCENT', fee: 1.5, stage: 'DONE', since: 3 },
  { ...bare, kind: 'BUY', name: 'Test Buyer Eight', place: 'Flat at Joshipura', amount: 2_900_000, stage: 'LOST', since: 15, note: 'Bought from a relative.' },
];

/** Closed long ago, all of the commission came: so Home and the report have months, and a year before, to compare (Phase 5.9). */
const OLDER: TestDeal[] = [
  { ...bare, kind: 'RENT', name: 'Test Tenant Eleven', place: 'Shop at Moti Baug', amount: 11_000, feeKind: 'MONTHS', fee: 1, stage: 'DONE', since: 1, paid: [[5_000, 1], [6_000, 0]] },
  { ...bare, kind: 'BUY', name: 'Test Buyer Twelve', place: 'Flat at Joshipura', amount: 2_600_000, feeKind: 'PERCENT', fee: 1, stage: 'DONE', since: 40, paid: [[26_000, 36]] },
  { ...bare, kind: 'SELL', name: 'Test Owner D', place: 'Plot at Bypass', amount: 2_100_000, feeKind: 'PERCENT', fee: 2, stage: 'DONE', since: 75, paid: [[20_000, 74], [22_000, 66]] },
  { ...bare, kind: 'RENT', name: 'Test Tenant Thirteen', place: 'Flat at Zanzarda Road', amount: 16_000, feeKind: 'MONTHS', fee: 1, stage: 'DONE', since: 110, paid: [[16_000, 105]] },
  { ...bare, kind: 'BUY', name: 'Test Buyer Fourteen', place: 'House at Girnar Road', amount: 5_800_000, feeKind: 'PERCENT', fee: 1, stage: 'DONE', since: 150, paid: [[58_000, 140]] },
  { ...bare, kind: 'SELL', name: 'Test Owner E', place: 'Farm at Vanthali Road', amount: 4_000_000, feeKind: 'PERCENT', fee: 1, stage: 'DONE', since: 390, paid: [[40_000, 380]] },
];

/** Deals and commission of the same test broker (Phase 5.4). */
export async function fillTestDeals(db: Db, secret: string, brokerId: string): Promise<void> {
  // A test broker filled before Phase 5.9 has the first ones already.
  const there = (deal: TestDeal | undefined) => db.brokerDeal.count({ where: { brokerId, deletedAt: null, searchKeys: { hasEvery: askedKeys(secret, deal?.name ?? '') } } });
  const deals = [...((await there(DEALS[0])) > 0 ? [] : DEALS), ...((await there(OLDER[0])) > 0 ? [] : OLDER)];
  if (deals.length === 0) return;
  const own = await db.listing.findFirst({ where: { ownerId: brokerId, status: 'LIVE', deletedAt: null }, orderBy: { id: 'asc' }, select: { id: true } });
  for (const { stage, since, own: his, paid = [], ...input } of deals.reverse()) {
    const customer = await db.brokerCustomer.findFirst({ where: { brokerId, deletedAt: null, searchKeys: { hasEvery: askedKeys(secret, input.name) } }, select: { id: true } });
    const received = paid.reduce((sum, [amount]) => sum + amount, 0);
    const deal = { ...input, customerId: customer?.id ?? null, listingId: his ? (own?.id ?? null) : null };
    const { id } = await db.brokerDeal.create({ data: { brokerId, ...sealedDeal(secret, deal), stage, stageAt: new Date(Date.now() - since * DAY), received }, select: { id: true } });
    for (const [amount, ago] of paid) await db.brokerDealPayment.create({ data: { brokerId, dealId: id, amount, paidOn: new Date(indiaDay(new Date(Date.now() - ago * DAY))) } });
  }
}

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
