import type { TestPerson } from '../agreements/test-agreements.js';
import { decryptText, encryptText } from '../common/crypto.js';
import type { DatabaseService, DbActor } from '../database/database.service.js';
import { keysOf } from './leads.service.js';

const DAY = 24 * 3_600_000;
const SYSTEM: DbActor = { kind: 'system', reason: 'test leads' };
/** 11:00 in India, so many days from today. */
const eleven = (days: number) => new Date(Math.ceil((Date.now() + days * DAY) / DAY) * DAY + 5.5 * 3_600_000);
/** Who asked about a project. "Test Shanti Heights" of a builder (Phase 6.5): one that nobody has yet, one who wants to come, one whose visit is fixed, one the office wrote down. The township of a developer (Phase 7.3): a new one, and one who wants to come. */
const HEIGHTS = 'Test Shanti Heights';
const GREENS = 'Test Gir Greens Township';
const ASKED = [
  { about: HEIGHTS, from: 'Test Customer 2', to: null, as: 'NEW' },
  { about: HEIGHTS, from: 'Test Customer 3', to: 'Test Builder 1 Sales 1', as: 'ASKS' },
  { about: HEIGHTS, from: 'Test Customer 4', to: 'Test Builder 1 Sales 2', as: 'FIXED' },
  { about: GREENS, from: 'Test Customer 2', to: null, as: 'NEW' },
  { about: GREENS, from: 'Test Customer 3', to: null, as: 'ASKS' },
] as const;
const OWN = { name: 'Test Visitor Meena', phone: '0000000901', to: 'Test Builder 1 Sales 1' };

/** Each step as the member himself; what is there already stays as it is. */
export async function fillTestLeads(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  const idOf = (name: string) => people.find((p) => p.name === name)?.id;
  const owner = idOf('Test Builder 1');
  const live = await database.run(SYSTEM, (db) => db.project.findMany({ where: { isTest: true, name: { in: [HEIGHTS, GREENS] }, status: 'LIVE', deletedAt: null }, select: { id: true, name: true } }));
  const projectOf = (name: string) => live.find((p) => p.name === name)?.id;
  if (!owner) return;
  const asOwner: DbActor = { kind: 'member', userId: owner, role: 'BUILDER' };
  for (const { about, from, to, as } of ASKED) {
    const who = idOf(from);
    const projectId = projectOf(about);
    if (!who || !projectId) continue;
    const id = await database.run({ kind: 'member', userId: who, role: 'CUSTOMER', market: true }, async (db) => {
      if ((await db.enquiry.count({ where: { projectId, fromId: who } })) > 0) return null;
      const me = await db.user.findUniqueOrThrow({ where: { id: who }, select: { fullName: true, phoneEncrypted: true } });
      const visit = as === 'ASKS' ? { visitAt: eleven(2), visitState: 'ASKED', visitBy: 'FROM' } : as === 'FIXED' ? { visitAt: eleven(1), visitState: 'AGREED', visitBy: 'TO' } : {};
      const made = await db.enquiry.create({ data: { projectId, fromId: who, toId: who, ...visit }, select: { id: true } });
      const phone = me.phoneEncrypted ? (decryptText(secret, 'phone', me.phoneEncrypted) ?? '').replace(/^\+91/, '') : null;
      const { keys, customer } = keysOf(secret, projectId, me.fullName ?? '', phone);
      await db.$executeRaw`SELECT lead_keys(${made.id}::uuid, ${keys}::text[], ${customer})`;
      return made.id;
    });
    const assignedTo = to && idOf(to);
    if (id && assignedTo) await database.run(asOwner, (db) => db.projectLead.update({ where: { id }, data: { assignedTo, ...(as === 'FIXED' ? { status: 'CONTACTED', openedAt: new Date() } : {}) } }));
  }
  const projectId = projectOf(HEIGHTS);
  if (!projectId) return;
  await database.run(asOwner, async (db) => {
    const company = await db.company.findUnique({ where: { ownerId: owner }, select: { id: true } });
    if (!company || (await db.projectLead.count({ where: { projectId, source: 'OWN' } })) > 0) return;
    const { keys, customer } = keysOf(secret, projectId, OWN.name, OWN.phone);
    const sealed = (text: string) => encryptText(secret, 'project-lead', text);
    const { id } = await db.projectLead.create({ data: { projectId, companyId: company.id, source: 'OWN', nameEncrypted: sealed(OWN.name), phoneEncrypted: sealed(OWN.phone), searchKeys: keys, customerKey: customer, assignedTo: idOf(OWN.to) ?? null, addedBy: owner, status: 'CONTACTED', noteEncrypted: sealed('Came to the office. Wants 3 BHK, looks at block B.') }, select: { id: true } });
    const unit = await db.projectUnit.findFirst({ where: { projectId, status: 'AVAILABLE', bhk: 3, deletedAt: null }, orderBy: { id: 'asc' }, select: { id: true } });
    if (unit) await db.projectUnit.update({ where: { id: unit.id }, data: { status: 'BOOKED', bookedAt: new Date(), changedBy: owner, leadId: id } });
  });
}
