import type { DatabaseService, DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { openWords } from '../broker/broker-book.js';
import { today } from '../listings/per-day.service.js';
import { givenLead } from '../projects/leads.service.js';
import { PROJECT_LINE, projectLine } from '../projects/project-view.js';
import { AANGAN_LINE } from './aangan-line.js';
import { answerUntil } from './agreement-state.js';
import type { Terms } from './agreement-view.js';
import { lowest, projectGlimpse } from './project-shares.service.js';
import type { TestPerson } from './test-agreements.js';

const DAY = 24 * 3_600_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
/** Projects for all brokers (Phase 6.7, of a developer 8.5): of each one broker waits for the yes, the other brokers can try all. */
const OFFERS: { project: string; from: string; terms: Omit<Terms, 'exclusive'>; asked: string }[] = [
  { project: 'Test Shanti Villas', from: 'Test Builder 1', terms: { feeKind: 'PERCENT', fee: 2, days: 90, words: 'Please bring the customer to our office first.' }, asked: 'Test Broker 1' },
  { project: 'Test Girnar Square', from: 'Test Builder 2', terms: { feeKind: 'AMOUNT', fee: 40_000, days: 180, words: null }, asked: 'Test Broker 3' },
  { project: 'Test Girnar Meadows', from: 'Test Developer 2', terms: { feeKind: 'PERCENT', fee: 1.5, days: 180, words: 'We show the site every Sunday.' }, asked: 'Test Broker 1' },
];
/**
 * Whom "Test Broker 1" brought to a project that he sells whole. To the builder's: one only registered, one who comes to see it, one who bought two flats (one commission
 * is paid, one not). To the developer's (Phase 7.10): one only registered, one who bought two plots.
 */
const BROUGHT: { project: string; owner: string; of: Prisma.ProjectUnitWhereInput; people: { customer: string; given: boolean; visit?: number; bought?: number }[] }[] = [
  {
    project: 'Test Shanti Heights',
    owner: 'Test Builder 1',
    of: { bhk: 2 },
    people: [
      { customer: 'Test Buyer Five', given: false },
      { customer: 'Test Buyer Three', given: true, visit: 2 },
      { customer: 'Test Buyer One', given: true, bought: 2 },
    ],
  },
  {
    project: 'Test Gir Greens Township',
    owner: 'Test Developer 1',
    of: { kind: 'PLOT', name: { startsWith: 'A-' } },
    people: [
      { customer: 'Test Buyer Five', given: false },
      { customer: 'Test Buyer Three', given: true, bought: 2 },
    ],
  },
];

/** Each step as the member himself. What was tried out already stays as it is. */
export async function fillTestSales(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  const as = (who: TestPerson): DbActor => ({ kind: 'member', userId: who.id, role: who.role as 'BROKER' | 'BUILDER' | 'DEVELOPER', market: true });
  const of = (name: string) => people.find((p) => p.name === name);
  for (const { project, from, terms, asked } of OFFERS) {
    const [giver, taker] = [of(from), of(asked)];
    if (!giver || !taker) continue;
    const said = (at: Date) => ({ termsAt: at, moneyAt: at, line: AANGAN_LINE.en });
    const put = await database.run(as(giver), async (db) => {
      const row = await db.project.findFirst({ where: { name: project, status: 'LIVE', deletedAt: null, company: { ownerId: giver.id } }, include: PROJECT_LINE });
      if (!row || (await db.projectOffer.count({ where: { projectId: row.id } })) > 0) return null;
      const { id } = await db.projectOffer.create({ data: { projectId: row.id, ownerId: giver.id, ...terms, ...said(ago(2)), createdAt: ago(2) }, select: { id: true } });
      const free = await db.projectUnit.findMany({ where: { projectId: row.id, status: 'AVAILABLE', deletedAt: null }, select: { price: true } });
      return { projectId: row.id, projectOfferId: id, property: projectGlimpse(projectLine(secret, row), lowest(free.map((u) => ({ price: u.price === null ? null : Number(u.price) }))), null) };
    });
    if (!put) continue;
    const { property, ...about } = put;
    await database.run(as(taker), async (db) => {
      const at = ago(1);
      const { id } = await db.agreement.create({ data: { kind: 'PROJECT', ...about, fromId: giver.id, toId: taker.id, turnId: giver.id, answerBy: answerUntil(at), createdAt: at }, select: { id: true } });
      await db.agreementVersion.create({ data: { agreementId: id, no: 1, byId: taker.id, ...terms, exclusive: false, property: { ...property } as unknown as Prisma.InputJsonObject, createdAt: at } });
      await db.agreementEvent.create({ data: { agreementId: id, no: 1, byId: taker.id, what: 'SENT', at, ...said(at) } });
    });
  }
  const broker = of('Test Broker 1');
  for (const b of BROUGHT) {
    const owner = of(b.owner);
    if (broker && owner) await brought(database, secret, b, as(broker), as(owner), owner.id);
  }
}

async function brought(database: DatabaseService, secret: string, { project, of, people }: (typeof BROUGHT)[number], broker: DbActor, owner: DbActor, ownerId: string): Promise<void> {
  const leads = await database.run(broker, async (db) => {
    const a = await db.agreement.findFirst({ where: { kind: 'PROJECT', status: 'ACTIVE', project: { name: project }, units: { none: {} } }, select: { id: true, projectId: true } });
    if (!a?.projectId || (await db.projectClaim.count({ where: { agreementId: a.id } })) > 0) return [];
    const customers = await db.brokerCustomer.findMany({ where: { deletedAt: null, phoneEncrypted: { not: null } }, orderBy: { id: 'asc' } });
    const made: { id: string; visit?: number; bought?: number }[] = [];
    for (const { customer: name, given, ...then } of people) {
      const customer = customers.find((c) => openWords(secret, c.nameEncrypted) === name);
      if (!customer) continue;
      const lead = givenLead(secret, a.projectId, name, (openWords(secret, customer.phoneEncrypted) ?? '').slice(-10));
      await db.$queryRaw`SELECT state FROM project_claim(${a.id}::uuid, ${customer.id}::uuid, ${lead.customer}, ${today(new Date())}, 1000)`;
      const claim = given && (await db.projectClaim.findFirst({ where: { agreementId: a.id, customerId: customer.id }, select: { id: true } }));
      if (!claim) continue;
      const [row] = await db.$queryRaw<{ lead: string }[]>`SELECT project_claim_give(${claim.id}::uuid, ${lead.name}, ${lead.phone}, ${lead.keys}::text[]) AS lead`;
      if (row) made.push({ id: row.lead, ...then });
    }
    return made;
  });
  await database.run(owner, async (db) => {
    for (const { id, visit, bought = 0 } of leads) {
      const { projectId } = await db.projectLead.update({ where: { id }, data: { status: 'CONTACTED', openedAt: new Date() }, select: { projectId: true } });
      // 16:30 in India.
      if (visit) await db.projectVisit.create({ data: { leadId: id, at: new Date(Math.ceil((Date.now() + visit * DAY) / DAY) * DAY + 11 * 3_600_000), state: 'AGREED', by: 'COMPANY' } });
      const units = await db.projectUnit.findMany({ where: { projectId, status: 'AVAILABLE', ...of, deletedAt: null }, orderBy: { id: 'desc' }, take: bought, select: { id: true } });
      for (const unit of units) {
        await db.projectUnit.update({ where: { id: unit.id }, data: { status: 'BOOKED', bookedAt: ago(1), changedBy: ownerId, leadId: id } });
        await db.projectUnit.update({ where: { id: unit.id }, data: { status: 'SOLD', soldAt: new Date(), changedBy: ownerId } });
      }
      const deal = bought ? await db.projectDeal.findFirst({ where: { projectId, paidAt: null }, orderBy: { id: 'asc' }, select: { id: true } }) : null;
      if (deal) await db.projectDeal.update({ where: { id: deal.id }, data: { paidAt: new Date() } });
    }
  });
}
