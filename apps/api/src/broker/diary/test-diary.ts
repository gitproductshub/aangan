import { visitAt } from '@aangan/validation';
import { timeId } from '../../common/crypto.js';
import { searchKeys } from '../../common/search-keys.js';
import type { DatabaseService, DbActor } from '../../database/database.service.js';
import type { FileStorage } from '../../storage/storage.types.js';
import { sealWords } from '../broker-book.js';
import { type ContactInput, own, type PropertyDetails, sealedContact, sealedProperty } from './diary-shapes.js';
import { storeSealed } from './diary-store.js';

const DAY = 24 * 3_600_000;
const FLAT = '01992000-0000-7000-8000-000000000101';
const PLOT = '01992000-0000-7000-8000-000000000105';
const SHOP = '01992000-0000-7000-8000-000000000107';
const on = (days: number, hour: number) => new Date(visitAt(new Date(Date.now() + days * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10), hour));

/** One of every kind; the numbers are ones that nobody can have. */
const CONTACTS: (ContactInput & { note?: string })[] = [
  { kind: 'OWNER', name: 'Test Owner Private', phone: '0000000301', note: 'Wants to sell quietly, nobody in the family knows yet.' },
  { kind: 'CLIENT', name: 'Test Client Meena', phone: '0000000302' },
  { kind: 'BROKER', name: 'Test Dalal Friend', phone: '0000000303', note: 'Knows the farm land near Vanthali.' },
  { kind: 'OTHER', name: 'Test Lawyer', phone: '0000000304' },
];
const bare: PropertyDetails = { place: '', address: null, price: null, size: null, unit: null, bhk: null, note: null };
const PROPERTIES: (PropertyDetails & { purpose: 'SELL' | 'RENT'; typeId: string; owned?: boolean })[] = [
  { purpose: 'SELL', typeId: FLAT, place: 'Zanzarda Road', address: 'Test house 9, behind the school', price: 5_200_000, size: 1350, unit: 'SQFT', bhk: 3, note: 'Not public yet: he decides after Diwali.\nKey is with the neighbour.', owned: true },
  { ...bare, purpose: 'SELL', typeId: PLOT, place: 'Bypass', price: 2_800_000, size: 200, unit: 'SQYD' },
  { ...bare, purpose: 'RENT', typeId: SHOP, place: 'M G Road', price: 18_000 },
];
/** Days from now and the hour; the first one is late. */
const NOTES: { text: string; at?: [number, number]; done?: boolean }[] = [
  { text: 'Ask the bank about the loan of Meena', at: [-1, 11] },
  { text: 'Meeting at the registrar', at: [1, 12] },
  { text: 'Stamp duty: ask the lawyer about the new rate.' },
  { text: 'Send photos of the plot', at: [-2, 10], done: true },
];
/** One page with one line. */
export function testPaper(line: string): Buffer {
  const text = `BT /F1 20 Tf 40 100 Td (${line}) Tj ET`;
  return Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 520 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${text.length}>>stream
${text}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`);
}

/** The private diary of a test broker (Phase 5.5), written as himself: the database takes it from nobody else. */
export async function fillTestDiary(database: DatabaseService, storage: FileStorage | null, secret: string, brokerId: string, picture: () => Promise<{ big: Buffer; small: Buffer }>): Promise<void> {
  const himself: DbActor = { kind: 'member', userId: brokerId, role: 'BROKER' };
  if ((await database.run(himself, (db) => db.brokerContact.count({ where: own(brokerId) }))) > 0) return;
  const [photoId, paperId] = [timeId(), timeId()];
  const paper = testPaper('Test paper, only for you');
  if (storage) {
    const { big, small } = await picture();
    await storeSealed(storage, secret, photoId, [['big', big], ['small', small]]);
    await storeSealed(storage, secret, paperId, [['file', paper]]);
  }
  await database.run(himself, async (db) => {
    let owner: string | null = null;
    // The last one first: the first one here stands on top.
    for (const { note, ...contact } of [...CONTACTS].reverse()) {
      const { id } = await db.brokerContact.create({ data: { brokerId, ...sealedContact(secret, contact) }, select: { id: true } });
      if (note) await db.brokerNote.create({ data: { brokerId, contactId: id, textEncrypted: sealWords(secret, note) } });
      if (contact.kind === 'OWNER') owner = id;
    }
    for (const { owned, ...property } of [...PROPERTIES].reverse()) {
      const { id } = await db.brokerProperty.create({ data: { brokerId, contactId: owned ? owner : null, ...sealedProperty(secret, property) }, select: { id: true } });
      if (owned && storage) await db.brokerFile.create({ data: { id: photoId, brokerId, propertyId: id, kind: 'PHOTO', bytes: 100_000 } });
    }
    for (const { text, at, done } of [...NOTES].reverse()) await db.brokerNote.create({ data: { brokerId, textEncrypted: sealWords(secret, text), remindAt: at ? on(...at) : null, doneAt: done ? new Date() : null } });
    const name = 'Test paper';
    if (storage) await db.brokerFile.create({ data: { id: paperId, brokerId, kind: 'PDF', bytes: paper.length, nameEncrypted: sealWords(secret, name), searchKeys: searchKeys(secret, name, null) } });
  });
}
