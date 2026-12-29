import { encryptText } from '../common/crypto.js';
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
/** What the test shops were asked (Phase 8.3): each state, with words and without; some gave stars, the first shop has enough of them to show (Phase 8.4). The shop in the demo has none: so one sees it empty. */
const ASKED_SHOP = [
  { from: 'Test Customer 4', to: 'Test Vendor 1', as: 'CLOSED', words: 'Wardrobe for one bedroom, with a mirror.', note: 'Work done, all paid.', stars: 5, points: ['GOOD_WORK', 'ON_TIME'] },
  { from: 'Test Customer 3', to: 'Test Vendor 1', as: 'CONTACTED', words: 'I have a new 3 BHK flat. Kitchen and two wardrobes. What would it cost?', note: 'Goes to see the flat on Sunday.', stars: 4, points: ['POLITE', 'FAIR_PRICE'] },
  { from: 'Test Customer 2', to: 'Test Vendor 1', as: 'NEW', words: 'Modular kitchen for a flat near the bus stand, about 90 sq ft. Can you come this week?', stars: 5, points: ['POLITE', 'GOOD_WORK'] },
  { from: 'Test Customer 2', to: 'Test Vendor 2', as: 'NEW', words: null },
  { from: 'Test Customer 4', to: 'Test Vendor 2', as: 'CONTACTED', words: 'Two fans and one light do not work.', stars: 2, points: ['LATE'] },
  // Phase 8.9: a broker, a builder and a developer ask a shop too.
  { from: 'Test Broker 1', to: 'Test Vendor 2', as: 'NEW', words: 'My office needs new lights and two fans.' },
  { from: 'Test Builder 1', to: 'Test Vendor 1', as: 'CONTACTED', words: 'Kitchen for the sample flat of my new project.' },
  { from: 'Test Developer 1', to: 'Test Vendor 3', as: 'NEW', words: 'Tiles for the site office, about 400 sq ft.' },
  { from: 'Test Customer 3', to: 'Test Vendor 3', as: 'NEW', words: 'Solar panels for the roof of my house, 3 kW.' },
] as const;

/** Enquiries of the test accounts. Each step as the member himself; what is there already stays as it is. */
export async function fillTestEnquiries(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  const as = (userId: string, name: string): DbActor => ({ kind: 'member', userId, role: name.includes('Broker') ? 'BROKER' : name.includes('Builder') ? 'BUILDER' : name.includes('Developer') ? 'DEVELOPER' : name.includes('Vendor') ? 'VENDOR' : 'CUSTOMER', market: true });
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
  for (const { from, to, as: state, words, ...more } of ASKED_SHOP) {
    const who = people.find((p) => p.name === from);
    const owner = people.find((p) => p.name === to);
    if (!who || !owner) continue;
    const shop = await database.run(as(owner.id, to), (db) => db.vendorShop.findUnique({ where: { userId: owner.id }, select: { id: true, name: true } }));
    if (!shop?.name) continue;
    const id = await database.run(as(who.id, from), async (db) => {
      if ((await db.enquiry.count({ where: { fromId: who.id, shopId: shop.id } })) > 0) return null;
      return (await db.enquiry.create({ data: { shopId: shop.id, fromId: who.id, toId: owner.id, wordsEncrypted: words && encryptText(secret, 'enquiry-words', words) }, select: { id: true } })).id;
    });
    if ('stars' in more) await database.run(as(who.id, from), async (db) => {
      if ((await db.rating.count({ where: { fromId: who.id, toId: owner.id } })) === 0) await db.rating.create({ data: { fromId: who.id, toId: owner.id, stars: more.stars, points: [...more.points] } });
    });
    const noteEncrypted = 'note' in more ? encryptText(secret, 'enquiry-note', more.note) : null;
    if (id && state !== 'NEW') await database.run(as(owner.id, to), (db) => db.enquiry.update({ where: { id }, data: { status: state, openedAt: new Date(), noteEncrypted } }));
  }
}
