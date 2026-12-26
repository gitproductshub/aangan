import { askedKeys } from '../common/search-keys.js';
import { type CustomerInput, sealedCustomer } from '../broker/broker-book.js';
import { ClaimsService } from '../broker/claims.service.js';
import type { AppConfig } from '../config.js';
import type { DatabaseService, Db, DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AANGAN_LINE } from './aangan-line.js';
import { answerUntil, validUntil } from './agreement-state.js';
import type { Terms } from './agreement-view.js';
import { wantOf } from './needs.service.js';
import type { TestPerson } from './test-agreements.js';

const DAY = 24 * 3_600_000;
const FLAT = '01992000-0000-7000-8000-000000000101';
/** Of "Test Broker 2"; the first one has the same number as "Test Buyer Three" of Test Broker 1, so "somebody else was first" can be seen. */
const HIS: CustomerInput[] = [
  { name: 'Test Buyer Nine', phone: '0000000203', purpose: 'SELL', typeId: FLAT, areaText: 'Zanzarda Road', bhk: 2, max: 3_500_000 },
  { name: 'Test Tenant Ten', phone: '0000000210', purpose: 'RENT', typeId: FLAT, areaText: 'Joshipura', bhk: 2, max: 12_000 },
];
const half: Terms = { feeKind: 'PERCENT', fee: 50, days: 60, exclusive: false, words: null };
/** What a customer looks for, with another broker: one that runs, one that waits for him, one that he has to answer. */
const NEEDS = [
  { of: 'Test Buyer One', from: 'Test Broker 1', to: 'Test Broker 2', terms: half, active: true },
  { of: 'Test Buyer Three', from: 'Test Broker 1', to: 'Test Broker 3', terms: { ...half, fee: 40, words: 'A corner house if you can.' }, active: false },
  { of: 'Test Tenant Ten', from: 'Test Broker 2', to: 'Test Broker 1', terms: { ...half, feeKind: 'AMOUNT', fee: 5000 } satisfies Terms, active: false },
];
/** Registered for Test property 16, which both sell: Broker 2 was first with one, Broker 1 with the other. */
const CLAIMS = [
  { of: 'Test Buyer Nine', by: 'Test Broker 2' },
  { of: 'Test Buyer One', by: 'Test Broker 1' },
];

/** Customers between the test brokers (Phase 5.8). Each step as the broker himself; what was tried out already stays as it is. */
export async function fillTestNeeds(database: DatabaseService, config: AppConfig, people: TestPerson[]): Promise<void> {
  const secret = config.hashSecret;
  const person = (name: string) => people.find((p) => p.name === name);
  const as = (who: TestPerson): DbActor => ({ kind: 'member', userId: who.id, role: 'BROKER', market: true });
  const find = (db: Db, who: TestPerson, name: string) => db.brokerCustomer.findFirst({ where: { brokerId: who.id, deletedAt: null, searchKeys: { hasEvery: askedKeys(secret, name) } }, include: { type: true } });
  const second = person('Test Broker 2');
  if (second) {
    await database.run(as(second), async (db) => {
      for (const input of HIS) if (!(await find(db, second, input.name))) await db.brokerCustomer.create({ data: { brokerId: second.id, ...sealedCustomer(secret, input) } });
    });
  }
  for (const { of, from, to, terms, active } of NEEDS) {
    const [giver, taker] = [person(from), person(to)];
    if (!giver || !taker) continue;
    const at = new Date(Date.now() - DAY);
    const said = { at, termsAt: at, moneyAt: at, line: AANGAN_LINE.en };
    const id = await database.run(as(giver), async (db) => {
      const customer = await find(db, giver, of);
      const about = customer && wantOf(customer);
      if (!customer || !about || (await db.customerNeed.count({ where: { customerId: customer.id } })) > 0) return null;
      const made = await db.agreement.create({ data: { kind: 'NEED', fromId: giver.id, toId: taker.id, turnId: taker.id, answerBy: answerUntil(at), createdAt: at }, select: { id: true } });
      await db.agreementVersion.create({ data: { agreementId: made.id, no: 1, byId: giver.id, ...terms, property: { ...about } as unknown as Prisma.InputJsonObject, createdAt: at } });
      await db.agreementEvent.create({ data: { agreementId: made.id, no: 1, byId: giver.id, what: 'SENT', ...said } });
      await db.customerNeed.create({ data: { agreementId: made.id, brokerId: giver.id, customerId: customer.id } });
      return made.id;
    });
    if (!id || !active) continue;
    await database.run(as(taker), async (db) => {
      await db.agreementEvent.create({ data: { agreementId: id, no: 1, byId: taker.id, what: 'ACCEPTED', ...said } });
      await db.agreement.update({ where: { id }, data: { status: 'ACTIVE', agreedNo: 1, acceptedAt: at, validUntil: validUntil(at, terms.days), turnId: null, answerBy: null } });
    });
  }
  const claims = new ClaimsService(config, database);
  for (const { of, by } of CLAIMS) {
    const who = person(by);
    if (!who) continue;
    const found = await database.run(as(who), async (db) => {
      const customer = await find(db, who, of);
      const listing = await db.listing.findFirst({ where: { status: 'LIVE', deletedAt: null, isTest: true, description: { startsWith: 'Test property 16.' } }, select: { id: true } });
      return customer?.phoneEncrypted && listing ? { customerId: customer.id, listingId: listing.id } : null;
    });
    if (found) await claims.claim(as(who), found.listingId, found.customerId).catch(() => null);
  }
}
