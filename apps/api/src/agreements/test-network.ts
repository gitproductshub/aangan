import type { NetworkAccess } from '@aangan/validation';
import type { DatabaseService, DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { FULL, listingFull } from '../listings/listing-view.js';
import { AANGAN_LINE } from './aangan-line.js';
import { answerUntil, validUntil } from './agreement-state.js';
import { glimpse } from './agreement-view.js';
import type { TestPerson } from './test-agreements.js';

const DAY = 24 * 3_600_000;
interface TestOffer {
  /** The beginning of its description: "Test property 25." */
  property: number;
  from: string;
  feeKind: 'PERCENT' | 'AMOUNT';
  fee: number;
  days: number;
  words?: string;
  access: NetworkAccess;
  /** Who said "Interested" already. */
  asked?: string;
}
/** In the network in every way (Phase 5.7): one that waits for the check, one with a request to answer, one that he has, two to try. The first stands at the end of the list. */
const OFFERS: TestOffer[] = [
  { property: 18, from: 'Test Broker 1', feeKind: 'PERCENT', fee: 40, days: 60, access: 'FIVE' },
  { property: 19, from: 'Test Broker 1', feeKind: 'PERCENT', fee: 50, days: 90, access: 'ASK', asked: 'Test Broker 2' },
  { property: 28, from: 'Test Broker 3', feeKind: 'AMOUNT', fee: 20_000, days: 90, access: 'OPEN', asked: 'Test Broker 1' },
  { property: 26, from: 'Test Broker 3', feeKind: 'PERCENT', fee: 50, days: 60, words: 'Please call me a day before a visit.', access: 'FIVE', asked: 'Test Broker 2' },
  { property: 25, from: 'Test Broker 2', feeKind: 'PERCENT', fee: 50, days: 90, access: 'OPEN' },
  { property: 27, from: 'Test Broker 3', feeKind: 'AMOUNT', fee: 5500, days: 30, access: 'ASK' },
];

/** Each step as the broker himself. What was tried out already stays as it is. */
export async function fillTestNetwork(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  for (const { property, from, access, asked, feeKind, fee, days, words = null } of OFFERS) {
    const [giver, taker] = [from, asked].map((name) => people.find((p) => p.name === name));
    if (!giver) continue;
    const as = (who: TestPerson): DbActor => ({ kind: 'member', userId: who.id, role: 'BROKER', market: true });
    const at = new Date(Date.now() - DAY);
    const said = { termsAt: at, moneyAt: at, line: AANGAN_LINE.en };
    const put = await database.run(as(giver), async (db) => {
      const row = await db.listing.findFirst({ where: { ownerId: giver.id, status: { in: ['WAITING', 'LIVE'] }, deletedAt: null, description: { startsWith: `Test property ${property}.` } }, include: FULL });
      if (!row || (await db.networkOffer.count({ where: { listingId: row.id } })) > 0) return null;
      const { id } = await db.networkOffer.create({ data: { listingId: row.id, ownerId: giver.id, feeKind, fee, days, words, access, ...said, createdAt: at }, select: { id: true } });
      return { offerId: id, listingId: row.id, property: { ...glimpse(listingFull(secret, row, new Date())) } as unknown as Prisma.InputJsonObject };
    });
    if (!put || !taker) continue;
    await database.run(as(taker), async (db) => {
      const { id } = await db.agreement.create({ data: { kind: 'NETWORK', listingId: put.listingId, offerId: put.offerId, fromId: giver.id, toId: taker.id, turnId: giver.id, answerBy: answerUntil(at), createdAt: at }, select: { id: true } });
      await db.agreementVersion.create({ data: { agreementId: id, no: 1, byId: taker.id, feeKind, fee, days, words, exclusive: false, property: put.property, createdAt: at } });
      await db.agreementEvent.create({ data: { agreementId: id, no: 1, byId: taker.id, what: 'SENT', at, ...said } });
      if (access === 'ASK') return;
      await db.agreementEvent.create({ data: { agreementId: id, no: 1, byId: null, what: 'ACCEPTED', at, ...said } });
      await db.agreement.update({ where: { id }, data: { status: 'ACTIVE', agreedNo: 1, acceptedAt: at, validUntil: validUntil(at, days), turnId: null, answerBy: null } });
    });
  }
}
