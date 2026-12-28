import type { DatabaseService, Db, DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { FULL, listingFull } from '../listings/listing-view.js';
import { AANGAN_LINE } from './aangan-line.js';
import { type AgreementKind, answerUntil, validUntil } from './agreement-state.js';
import { type Glimpse, glimpse, type Terms } from './agreement-view.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ago = (days: number) => new Date(Date.now() - days * DAY);

type Role = 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'VENDOR' | 'DEVELOPER';
export interface TestPerson {
  id: string;
  role: string;
  name: string;
}
interface TestAgreement {
  kind: Extract<AgreementKind, 'OWNER_BROKER' | 'BROKER_BROKER'>;
  /** The beginning of its description: "Test property 16." */
  property: number;
  from: string;
  to: string;
  terms: Terms;
  as: As;
  other?: number;
}
/** How it stands: also "new terms", "no answer in time" and one where a side said "deal done". */
type As = 'PENDING' | 'COUNTER' | 'ACTIVE' | 'DEAL' | 'REJECTED' | 'EXPIRED' | 'ENDED';
/** What one is about, read as the one who sends it; `after` = what hangs on it. */
type About = (db: Db) => Promise<{ data: Pick<Prisma.AgreementUncheckedCreateInput, 'kind' | 'listingId' | 'projectId'>; about: Glimpse; after?: (agreementId: string) => Promise<unknown> } | null>;
const half: Terms = { feeKind: 'PERCENT', fee: 50, days: 90, exclusive: false, words: null };

/** Of the test brokers and owners, one in every state (Phase 5.6): what waits, what was sent, what is active, the old ones. */
const AGREEMENTS: TestAgreement[] = [
  { kind: 'BROKER_BROKER', property: 17, from: 'Test Broker 1', to: 'Test Broker 2', terms: { ...half, days: 30 }, as: 'ENDED' },
  { kind: 'BROKER_BROKER', property: 17, from: 'Test Broker 1', to: 'Test Broker 3', terms: { ...half, fee: 30 }, as: 'REJECTED' },
  { kind: 'BROKER_BROKER', property: 19, from: 'Test Broker 1', to: 'Test Broker 3', terms: half, as: 'EXPIRED' },
  { kind: 'BROKER_BROKER', property: 17, from: 'Test Broker 1', to: 'Test Broker 2', terms: { ...half, feeKind: 'AMOUNT', fee: 7000 }, as: 'COUNTER' },
  { kind: 'BROKER_BROKER', property: 16, from: 'Test Broker 1', to: 'Test Broker 3', terms: half, as: 'PENDING' },
  { kind: 'BROKER_BROKER', property: 16, from: 'Test Broker 1', to: 'Test Broker 2', terms: { ...half, words: 'Visits only after 5 in the evening. I come along.' }, as: 'ACTIVE' },
  { kind: 'BROKER_BROKER', property: 24, from: 'Test Broker 2', to: 'Test Broker 1', terms: { ...half, fee: 40, days: 60 }, as: 'DEAL' },
  { kind: 'BROKER_BROKER', property: 23, from: 'Test Broker 2', to: 'Test Broker 1', terms: { ...half, feeKind: 'AMOUNT', fee: 7500 }, as: 'PENDING' },
  { kind: 'OWNER_BROKER', property: 3, from: 'Test Customer 4', to: 'Test Broker 1', terms: { ...half, fee: 2, words: 'Keys are with the guard.' }, as: 'ACTIVE' },
  // Land for sale of the developers (Phase 7.10). Who asked about the first two stays with the developer: neither is active.
  { kind: 'OWNER_BROKER', property: 29, from: 'Test Developer 1', to: 'Test Broker 2', terms: { ...half, feeKind: 'AMOUNT', fee: 200_000 }, as: 'COUNTER', other: 300_000 },
  { kind: 'OWNER_BROKER', property: 30, from: 'Test Developer 1', to: 'Test Broker 1', terms: { ...half, fee: 1 }, as: 'PENDING' },
  { kind: 'OWNER_BROKER', property: 35, from: 'Test Developer 2', to: 'Test Broker 1', terms: { ...half, fee: 1, days: 180, words: 'Please call one day before a visit.' }, as: 'ACTIVE' },
];

/** Written step by step as the two people themselves: the database takes a yes from nobody else. What was tried out already stays as it is. */
export async function fillTestAgreements(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  const system: DbActor = { kind: 'system', reason: 'test agreements' };
  const there = await database.run(system, (db) => db.agreement.findMany({ where: { isTest: true, kind: { notIn: ['FOR_OWNER', 'NEED'] }, listing: { deletedAt: null } }, select: { kind: true, from: { select: { fullName: true } }, listing: { select: { description: true } } } }));
  const begins = (n: number) => `Test property ${n}.`;
  const tried = (a: TestAgreement) => there.some((t) => t.kind === a.kind && t.listing?.description?.startsWith(begins(a.property)));
  for (const a of AGREEMENTS) {
    const [from, to] = [a.from, a.to].map((name) => people.find((p) => p.name === name));
    if (!from || !to || tried(a)) continue;
    await writeTest(database, from, to, a, async (db) => {
      const row = await db.listing.findFirst({ where: { ownerId: from.id, status: 'LIVE', deletedAt: null, description: { startsWith: begins(a.property) } }, include: FULL });
      return row && { data: { kind: a.kind, listingId: row.id }, about: glimpse(listingFull(secret, row, new Date())) };
    });
  }
}

/** One agreement as it would have gone, each step as the member who does it. `other` = the amount of the new terms, `note` = why it was said no to or ended. */
export async function writeTest(database: DatabaseService, from: TestPerson, to: TestPerson, a: { terms: Terms; as: As; other?: number; note?: string }, find: About): Promise<void> {
  const as = (who: TestPerson): DbActor => ({ kind: 'member', userId: who.id, role: who.role as Role, market: true });
  const days = { PENDING: 1, COUNTER: 2, EXPIRED: 9, REJECTED: 12, ENDED: 20, ACTIVE: 4, DEAL: 10 }[a.as];
  const said = (at: Date) => ({ at, termsAt: at, moneyAt: at, line: AANGAN_LINE.en });
  const sent = ago(days);
  const id = await database.run(as(from), async (db) => {
    const found = await find(db);
    if (!found) return null;
    const made = await db.agreement.create({ data: { ...found.data, fromId: from.id, toId: to.id, turnId: to.id, answerBy: a.as === 'EXPIRED' ? ago(2) : answerUntil(a.as === 'PENDING' ? sent : new Date()), createdAt: sent }, select: { id: true } });
    const property = { ...found.about } as unknown as Prisma.InputJsonObject;
    await db.agreementVersion.create({ data: { agreementId: made.id, no: 1, byId: from.id, ...a.terms, property, createdAt: sent } });
    await db.agreementEvent.create({ data: { agreementId: made.id, no: 1, byId: from.id, what: 'SENT', ...said(sent) } });
    await found.after?.(made.id);
    return { id: made.id, property };
  });
  if (!id || a.as === 'PENDING' || a.as === 'EXPIRED') return;
  const at = new Date(sent.getTime() + 5 * HOUR);
  await database.run(as(to), async (db) => {
    const agreementId = id.id;
    const change = (data: Prisma.AgreementUncheckedUpdateInput) => db.agreement.update({ where: { id: agreementId }, data });
    if (a.as === 'COUNTER') {
      await db.agreementVersion.create({ data: { agreementId, no: 2, byId: to.id, ...a.terms, fee: a.other ?? 9000, property: id.property, createdAt: at } });
      await db.agreementEvent.create({ data: { agreementId, no: 2, byId: to.id, what: 'COUNTER', ...said(at) } });
      await change({ status: 'COUNTER', lastNo: 2, turnId: from.id, answerBy: answerUntil(at) });
    } else if (a.as === 'REJECTED') {
      await db.agreementEvent.create({ data: { agreementId, no: 1, byId: to.id, what: 'REJECTED', at, note: a.note ?? 'I have no customer for it now.' } });
      await change({ status: 'REJECTED', turnId: null, answerBy: null, endedAt: at });
    } else {
      await db.agreementEvent.create({ data: { agreementId, no: 1, byId: to.id, what: 'ACCEPTED', ...said(at) } });
      await change({ status: 'ACTIVE', agreedNo: 1, acceptedAt: at, validUntil: validUntil(at, a.terms.days), turnId: null, answerBy: null });
    }
  });
  if (a.as !== 'ENDED' && a.as !== 'DEAL') return;
  const later = new Date(at.getTime() + 4 * DAY);
  await database.run(as(from), async (db) => {
    if (a.as === 'DEAL') return void (await db.agreementEvent.create({ data: { agreementId: id.id, no: 1, byId: from.id, what: 'DEAL_DONE', at: later } }));
    await db.agreementEvent.create({ data: { agreementId: id.id, no: 1, byId: from.id, what: 'ENDED', at: later, note: a.note ?? 'I show it myself for now.' } });
    await db.agreement.update({ where: { id: id.id }, data: { status: 'ENDED', endedAt: later, turnId: null, answerBy: null } });
  });
}
