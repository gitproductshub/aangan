import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { EnquiryState, PartnerKind, UnitState } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, encryptText, keyedHash } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { askedKeys, searchKeys } from '../common/search-keys.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { waitingOf } from '../enquiries/waiting.js';
import { freshPartners } from '../developer/partners.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { LiveEvents } from '../live/live-events.js';
import { companyOf, companyPeople, type InCompany } from './project-company.js';

interface LeadVisit {
  at: string;
  /** ASKED = waits for an answer; OFF = one of them said no. */
  state: 'ASKED' | 'AGREED' | 'OFF';
  /** The company proposed the time. */
  mine: boolean;
}
export interface LeadLine {
  id: string;
  /** null = the account of who asked is not open any more. */
  name: string | null;
  /** The name is null when Sales cannot see the project just now (it is changed or checked). */
  project: { id: string; name: string | null };
  /** Who looks after them; null = not given yet. */
  to: { id: string; name: string } | null;
  /** ASKED = through Aangan, OWN = written down by the company, BROKER = a broker gave them (Phase 6.7). */
  source: 'ASKED' | 'OWN' | 'BROKER';
  /** Which broker brought them. */
  broker: string | null;
  status: EnquiryState;
  /** New for the one who reads it. */
  fresh: boolean;
  /** Over the number of the plan: who asked opens with a higher plan or next month (Phase 11.1). */
  waits: boolean;
  at: string;
  visit: LeadVisit | null;
}
export interface LeadFull extends LeadLine {
  phone: string | null;
  note: string | null;
  units: { id: string; name: string; status: UnitState }[];
}
/** New investors and owners of land, enquiries about the land he sells (SALE) and visits to answer where he asked himself (ASKED), and who waits for his yes to see papers. */
type DeveloperWaits = Record<PartnerKind | 'SALE' | 'ASKED' | 'PAPERS', number>;
export interface LeadNumbers {
  /** New ones and visits to answer that wait for this member. */
  waiting: number;
  notGiven: number;
  counts: Record<EnquiryState, number>;
  total: number;
  /** Of a developer: who else waits for him (Phase 7.7, 7.8). */
  others?: DeveloperWaits;
}
export interface LeadPerson {
  id: string;
  name: string;
  role: 'OWNER' | 'MANAGER' | 'SALES';
  /** Leads that are not closed. */
  open: number;
}
/** One visit in the calendar. */
export interface VisitLine extends LeadVisit {
  id: string;
  /** `waits`: he comes over the number of the plan (Phase 11.1). */
  lead: { id: string; name: string | null; waits: boolean };
  project: string | null;
  to: string | null;
}
export interface LeadFilter {
  status?: EnquiryState;
  /** Only the ones that nobody has yet. */
  free?: '1';
  projectId?: string;
  to?: string;
  q?: string;
}
export interface NewLead {
  projectId: string;
  name: string;
  phone: string;
  to: string | null;
}

const DAY_MS = 86_400_000;
/** So many visits at once; far more than a company has in six weeks. */
const MOST_VISITS = 500;
const seal = (secret: string, text: string) => encryptText(secret, 'project-lead', text);
const open = (secret: string, sealed: string | null) => (sealed ? decryptText(secret, 'project-lead', sealed) : null);
/** The same person in the same project, without a readable number. */
const customerKey = (secret: string, projectId: string, phone: string) => keyedHash(secret, 'project-lead', `${projectId} ${phone}`);
/** How somebody who asked through Aangan is found by the company (lead_keys). */
export const keysOf = (secret: string, projectId: string, name: string, phone: string | null) => ({ keys: searchKeys(secret, name, phone), customer: phone && customerKey(secret, projectId, phone) });

/** What a broker gives to a builder's company: sealed like everything it writes down itself. */
export const givenLead = (secret: string, projectId: string, name: string, phone: string) => ({ name: seal(secret, name), phone: seal(secret, phone), ...keysOf(secret, projectId, name, phone) });

/** Whose open screens change with this lead. Read by Aangan itself: the customer does not know who works there. */
export async function tellWatchers(database: DatabaseService, live: LiveEvents, leadId: string, not?: string): Promise<void> {
  const people = await database.run({ kind: 'system', reason: 'who has this lead' }, (db) => db.$queryRaw<{ id: string }[]>`SELECT id FROM lead_watchers(${leadId}::uuid) AS id`);
  for (const { id } of people) if (id !== not) live.tell(id, 'enquiries');
}

/** The brokers who brought these customers hear how it goes on (Phase 6.7). Asked by somebody of the company. */
export async function sellersOf(db: Db, leadIds: string[]): Promise<string[]> {
  if (leadIds.length === 0) return [];
  return (await db.$queryRaw<{ id: string }[]>`SELECT id FROM project_sellers(${leadIds}::uuid[]) AS id`).map((r) => r.id);
}

/** The names of these leads, as far as the one who asks has them. */
export async function leadNames(db: Db, secret: string, ids: string[]): Promise<Map<string, string | null>> {
  if (ids.length === 0) return new Map();
  const rows = await db.projectLead.findMany({ where: { id: { in: ids } }, select: { id: true, nameEncrypted: true } });
  const people = await peopleOf(db, rows.map((r) => r.id));
  return new Map(rows.map((r) => [r.id, nameOf(secret, r, people)]));
}
interface Person {
  id: string;
  name: string | null;
  waits: boolean;
  phone_encrypted: string | null;
  away: boolean;
}
const peopleOf = (db: Db, ids: string[]) => db.$queryRaw<Person[]>`SELECT * FROM lead_people(${ids}::uuid[])`;
function nameOf(secret: string, row: { id: string; nameEncrypted: string | null }, people: Person[]): string | null {
  const person = people.find((p) => p.id === row.id);
  return person ? (person.away ? null : person.name) : open(secret, row.nameEncrypted);
}

/**
 * The customers of a builder's company (P2 "Lead aur sales"; Phase 6.5): who asked about which project, who looks after them, and their visits. Owner and
 * manager have all of them, Sales only the ones given to him: each question is checked here and by the row-level security of the database.
 */
@Injectable()
export class LeadsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  async list(member: AuthMember, { status, free, projectId, to, q }: LeadFilter, page: ListQuery): Promise<ListPage<LeadLine>> {
    const keys = q ? askedKeys(this.config.hashSecret, q) : [];
    return this.database.run(actorOf(member), async (db) => {
      const company = await companyOf(db);
      const where: Prisma.ProjectLeadWhereInput = {
        ...mine(member, company),
        status,
        projectId,
        ...(free ? { assignedTo: null } : to ? { assignedTo: to } : {}),
        // Something was typed that no name can have ("..."): nobody, not everybody.
        ...(q ? (keys.length > 0 ? { searchKeys: { hasEvery: keys } } : { id: { in: [] } }) : {}),
      };
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.projectLead.findMany({ where: { AND: [where, from] }, ...rest }), () => db.projectLead.count({ where }));
      return { ...found, items: await this.lines(db, member, company, found.items) };
    });
  }

  numbers(member: AuthMember): Promise<LeadNumbers> {
    return this.database.run(actorOf(member), async (db) => this.numbersOf(db, member, await companyOf(db)));
  }

  async numbersOf(db: Db, member: AuthMember, company: InCompany | null): Promise<LeadNumbers> {
      const where = mine(member, company);
      const groups = await db.projectLead.groupBy({ by: ['status'], where, _count: true });
      const of = (status: EnquiryState) => groups.find((g) => g.status === status)?._count ?? 0;
      const counts = { NEW: of('NEW'), CONTACTED: of('CONTACTED'), CLOSED: of('CLOSED') };
      return {
        waiting: await db.projectLead.count({ where: { AND: [where, forMe(member, company), { OR: [{ status: 'NEW', openedAt: null }, { visits: { some: { state: 'ASKED', by: 'CUSTOMER', at: { gt: new Date() } } } }] }] } }),
        notGiven: company?.role === 'SALES' ? 0 : await db.projectLead.count({ where: { ...where, assignedTo: null, status: { not: 'CLOSED' } } }),
        counts,
        total: counts.NEW + counts.CONTACTED + counts.CLOSED,
        ...(member.role === 'DEVELOPER' ? { others: await this.others(db, member, company) } : {}),
      };
  }

  private async others(db: Db, member: AuthMember, company: InCompany | null): Promise<DeveloperWaits> {
    const { in: SALE, out: ASKED } = await waitingOf(db, member);
    const PAPERS = company ? await db.lockerDoor.count({ where: { state: 'ASKED', project: { companyId: company.id, deletedAt: null } } }) : 0;
    return { ...(company ? await freshPartners(db, company.id) : { INVEST: 0, LAND: 0 }), SALE, ASKED, PAPERS };
  }

  /** Who came last, for Home (Phase 6.9). */
  async latest(db: Db, member: AuthMember, company: InCompany, n: number): Promise<LeadLine[]> {
    return this.lines(db, member, company, await db.projectLead.findMany({ where: mine(member, company), orderBy: { id: 'desc' }, take: n }));
  }

  async one(member: AuthMember, id: string): Promise<LeadFull> {
    return this.database.run(actorOf(member), async (db) => {
      const { row, company } = await this.lead(db, id);
      const [line] = await this.lines(db, member, company, [row]);
      const [person] = row.enquiryId ? await peopleOf(db, [id]) : [];
      const units = await db.projectUnit.findMany({ where: { leadId: id, deletedAt: null }, orderBy: { id: 'asc' }, select: { id: true, name: true, status: true } });
      const phone = person ? person.phone_encrypted && decryptText(this.config.hashSecret, 'phone', person.phone_encrypted) : row.phoneEncrypted && `+91${open(this.config.hashSecret, row.phoneEncrypted)}`;
      return { ...line!, phone, note: open(this.config.hashSecret, row.noteEncrypted), units: units.map((u) => ({ ...u, status: u.status as UnitState })) };
    });
  }

  /** Somebody who came to the office or called. Sales writes down only his own. */
  async add(member: AuthMember, { projectId, name, phone, to }: NewLead): Promise<{ id: string }> {
    mayAdd(member);
    const secret = this.config.hashSecret;
    const lead = await this.database.run(actorOf(member), async (db) => {
      const company = await companyOf(db);
      const project = company && (await db.project.findFirst({ where: { id: projectId, companyId: company.id, deletedAt: null }, select: { id: true } }));
      if (!project) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
      const { keys, customer } = keysOf(secret, projectId, name, phone);
      // Two who write down the same person at once: one after the other.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`lead:${customer}`}, 0))`;
      const [there] = await db.$queryRaw<{ yes: boolean }[]>`SELECT lead_there(${projectId}::uuid, ${customer}) AS yes`;
      if (there?.yes) throw refuse('LEAD_THERE', HttpStatus.CONFLICT);
      const assignedTo = company.role === 'SALES' ? member.userId : to && (await this.person(db, to));
      return db.projectLead.create({
        data: { projectId, companyId: company.id, source: 'OWN', nameEncrypted: seal(secret, name), phoneEncrypted: seal(secret, phone), searchKeys: keys, customerKey: customer, assignedTo, addedBy: member.userId, ...(assignedTo === member.userId ? { openedAt: new Date() } : {}) },
        select: { id: true },
      });
    });
    await tellWatchers(this.database, this.live, lead.id, member.userId);
    return lead;
  }

  /** Who can get a lead, and how many each has open. */
  async people(member: AuthMember): Promise<LeadPerson[]> {
    return this.database.run(actorOf(member), async (db) => {
      const names = await db.$queryRaw<Omit<LeadPerson, 'open'>[]>`SELECT id, name, role FROM app_company_names()`;
      const groups = await db.projectLead.groupBy({ by: ['assignedTo'], where: { assignedTo: { in: names.map((n) => n.id) }, status: { not: 'CLOSED' } }, _count: true });
      return names.map((n) => ({ ...n, open: groups.find((g) => g.assignedTo === n.id)?._count ?? 0 }));
    });
  }

  /** P2 "Lead assignment": to somebody of the company, or back (null). For him it is a new one. */
  async give(member: AuthMember, id: string, to: string | null): Promise<void> {
    const before = await this.database.run(actorOf(member), async (db) => {
      const { row } = await this.lead(db, id);
      const assignedTo = to && (await this.person(db, to));
      if (row.assignedTo === assignedTo) return null;
      await db.projectLead.update({ where: { id }, data: { assignedTo, ...(row.status === 'NEW' ? { openedAt: assignedTo === member.userId ? new Date() : null } : {}) } });
      return row;
    });
    if (!before) return;
    if (before.assignedTo) this.live.tell(before.assignedTo, 'enquiries');
    await tellWatchers(this.database, this.live, id, member.userId);
    // The customer reads whom he talks to.
    await this.tellCustomer(before.enquiryId);
  }

  /** The one who has it looked at it: it is not counted as new any more. */
  async opened(member: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      const { company } = await this.lead(db, id);
      await db.projectLead.updateMany({ where: { AND: [{ id, openedAt: null }, forMe(member, company)] }, data: { openedAt: new Date() } });
    });
  }

  async setStatus(member: AuthMember, id: string, status: EnquiryState): Promise<void> {
    await this.change(member, id, { status });
  }

  async setNote(member: AuthMember, id: string, text: string): Promise<void> {
    await this.change(member, id, { noteEncrypted: text ? seal(this.config.hashSecret, text) : null });
  }

  /** Of an enquiry the customer has to say yes; with one the company wrote down the time was agreed on the phone. */
  async propose(member: AuthMember, id: string, at: Date): Promise<void> {
    await this.visit(member, id, async (db, row) => {
      if (row.enquiryId) return (await db.enquiry.updateMany({ where: { id: row.enquiryId }, data: { visitAt: at, visitState: 'ASKED', visitBy: 'TO' } })).count;
      const last = await db.projectVisit.findFirst({ where: { leadId: id }, orderBy: { createdAt: 'desc' } });
      const over = last?.state === 'AGREED' && last.at.getTime() < Date.now();
      if (last && !over) await db.projectVisit.update({ where: { id: last.id }, data: { at, state: 'AGREED', by: 'COMPANY' } });
      else await db.projectVisit.create({ data: { leadId: id, at, state: 'AGREED', by: 'COMPANY' } });
      return 1;
    });
  }

  /** Yes = agreed (only when the customer proposed it); no = off, also after it was agreed. */
  async answer(member: AuthMember, id: string, at: Date, yes: boolean): Promise<void> {
    await this.visit(member, id, async (db, row) => {
      if (row.enquiryId)
        return (
          await db.enquiry.updateMany({
            where: { id: row.enquiryId, visitAt: at, ...(yes ? { visitState: 'ASKED', visitBy: 'FROM', AND: { visitAt: { gt: new Date() } } } : { visitState: { in: ['ASKED', 'AGREED'] } }) },
            data: { visitState: yes ? 'AGREED' : 'OFF' },
          })
        ).count;
      return yes ? 0 : (await db.projectVisit.updateMany({ where: { leadId: id, at, state: 'AGREED' }, data: { state: 'OFF' } })).count;
    });
  }

  /** The calendar: from this day on, so many days. What was called off is not in it. */
  async visits(member: AuthMember, from: Date, days: number): Promise<VisitLine[]> {
    return this.database.run(actorOf(member), async (db) => {
      const company = await companyOf(db);
      return company ? this.visitsOf(db, member, company, from, days, MOST_VISITS) : [];
    });
  }

  async visitsOf(db: Db, member: AuthMember, company: InCompany, from: Date, days: number, most: number): Promise<VisitLine[]> {
      // Only the few words a calendar shows: a full month of a big company is hundreds of lines.
      const rows = await db.$queryRaw<{ id: string; at: Date; state: string; by: string; lead_id: string; name_encrypted: string | null; assigned_to: string | null; project: string | null }[]>`
        SELECT v.id, v.at, v.state, v.by, v.lead_id, l.name_encrypted, l.assigned_to, p.name AS project
        FROM project_visits v JOIN project_leads l ON l.id = v.lead_id LEFT JOIN projects p ON p.id = l.project_id
        WHERE l.company_id = ${company.id}::uuid AND (${company.role} <> 'SALES' OR l.assigned_to = ${member.userId}::uuid)
          AND v.at >= ${from} AND v.at < ${new Date(from.getTime() + days * DAY_MS)} AND v.state <> 'OFF'
        ORDER BY v.at, v.id LIMIT ${most}`;
      const asked = rows.filter((r) => r.name_encrypted === null).map((r) => r.lead_id);
      const people = asked.length ? await peopleOf(db, [...new Set(asked)]) : [];
      const names = new Map((await db.$queryRaw<{ id: string; name: string }[]>`SELECT id, name FROM app_company_names()`).map((n) => [n.id, n.name]));
      return rows.map((r) => ({
        id: r.id,
        ...visitOf(r),
        lead: { id: r.lead_id, name: nameOf(this.config.hashSecret, { id: r.lead_id, nameEncrypted: r.name_encrypted }, people), waits: people.some((p) => p.id === r.lead_id && p.waits) },
        project: r.project,
        to: (r.assigned_to && names.get(r.assigned_to)) || null,
      }));
  }

  /** A free unit of the project for this customer. Booked once: of two in the same second one is told "changed" (project_units_guard). */
  async book(member: AuthMember, id: string, unitId: string): Promise<void> {
    mayAdd(member);
    const { people, sellers } = await this.database.run(actorOf(member), async (db) => {
      const { row, company } = await this.lead(db, id);
      const unit = await db.projectUnit.findFirst({ where: { id: unitId, projectId: row.projectId, deletedAt: null }, select: { name: true } });
      if (!unit) throw refuse('UNIT_GONE', HttpStatus.NOT_FOUND);
      const { count } = await db.projectUnit.updateMany({ where: { id: unitId, status: 'AVAILABLE', deletedAt: null }, data: { status: 'BOOKED', bookedAt: new Date(), changedBy: member.userId, leadId: id } });
      if (count === 0) throw refuse('UNIT_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'unit.status', entityType: 'project', entityId: row.projectId, details: { unit: unit.name, from: 'AVAILABLE', to: 'BOOKED' } });
      return { people: await companyPeople(db, company.id), sellers: await sellersOf(db, [id]) };
    });
    for (const who of sellers) this.live.tell(who, 'agreements');
    for (const who of people) if (who !== member.userId) this.live.tell(who, 'projects');
  }

  private async change(member: AuthMember, id: string, data: Prisma.ProjectLeadUncheckedUpdateInput): Promise<void> {
    const sellers = await this.database.run(actorOf(member), async (db) => {
      await this.lead(db, id);
      await db.projectLead.update({ where: { id }, data });
      return data.status ? sellersOf(db, [id]) : [];
    });
    for (const who of sellers) this.live.tell(who, 'agreements');
    await tellWatchers(this.database, this.live, id, member.userId);
  }

  private async visit(member: AuthMember, id: string, work: (db: Db, row: { enquiryId: string | null }) => Promise<number>): Promise<void> {
    const { enquiryId, sellers } = await this.database.run(actorOf(member), async (db) => {
      const { row } = await this.lead(db, id);
      if ((await work(db, row)) === 0) throw refuse('VISIT_CHANGED', HttpStatus.CONFLICT);
      return { enquiryId: row.enquiryId, sellers: await sellersOf(db, [id]) };
    });
    for (const who of sellers) this.live.tell(who, 'agreements');
    await tellWatchers(this.database, this.live, id, member.userId);
    await this.tellCustomer(enquiryId);
  }

  private async tellCustomer(enquiryId: string | null): Promise<void> {
    if (!enquiryId) return;
    const row = await this.database.run({ kind: 'system', reason: 'whose enquiry this is' }, (db) => db.enquiry.findUnique({ where: { id: enquiryId }, select: { fromId: true } }));
    if (row) this.live.tell(row.fromId, 'enquiries');
  }

  /** One of the own company (of Sales: given to him); anybody else's reads as "not there". */
  private async lead(db: Db, id: string) {
    const company = await companyOf(db);
    const row = company && (await db.projectLead.findFirst({ where: { id, companyId: company.id } }));
    if (!row) throw refuse('LEAD_GONE', HttpStatus.NOT_FOUND);
    return { row, company };
  }

  private async person(db: Db, id: string): Promise<string> {
    const names = await db.$queryRaw<{ id: string }[]>`SELECT id FROM app_company_names()`;
    if (!names.some((n) => n.id === id)) throw refuse('TEAM_CHANGED', HttpStatus.CONFLICT);
    return id;
  }

  /** People, projects, who has them and the last visit: one question each for all of these rows. */
  private async lines(db: Db, member: AuthMember, company: InCompany | null, rows: Prisma.ProjectLeadGetPayload<object>[]): Promise<LeadLine[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    // One question for all that stands beside a lead: project, who looks after it, last visit, who brought the customer.
    const beside = await db.$queryRaw<{ id: string; project: string | null; to: string | null; broker: string | null; at: Date | null; state: string; by: string; person: string | null; person_name: string | null; away: boolean; waits: boolean }[]>`
      SELECT l.id, p.name AS project, n.name AS to, b.name AS broker, v.at, v.state, v.by, h.id AS person, h.name AS person_name, h.away, h.waits
      FROM project_leads l
      LEFT JOIN projects p ON p.id = l.project_id
      LEFT JOIN app_company_names() n ON n.id = l.assigned_to
      LEFT JOIN lead_brokers(${ids}::uuid[]) b ON b.id = l.id
      LEFT JOIN lead_people(${ids}::uuid[]) h ON h.id = l.id
      LEFT JOIN LATERAL (SELECT at, state, by FROM project_visits WHERE lead_id = l.id ORDER BY created_at DESC, id LIMIT 1) v ON true
      WHERE l.id = ANY(${ids}::uuid[])`;
    const of = new Map(beside.map((x) => [x.id, x]));
    return rows.map((r) => {
      const x = of.get(r.id);
      const my = r.assignedTo === member.userId || (r.assignedTo === null && company?.role !== 'SALES');
      return {
        id: r.id,
        name: x?.person ? (x.away ? null : x.person_name) : open(this.config.hashSecret, r.nameEncrypted),
        project: { id: r.projectId, name: x?.project ?? null },
        to: r.assignedTo && x?.to ? { id: r.assignedTo, name: x.to } : null,
        source: r.source as LeadLine['source'],
        broker: x?.broker ?? null,
        status: r.status as EnquiryState,
        fresh: my && r.status === 'NEW' && r.openedAt === null,
        waits: x?.waits === true,
        at: r.createdAt.toISOString(),
        visit: x?.at ? visitOf({ at: x.at, state: x.state, by: x.by }) : null,
      };
    });
  }
}

const visitOf = (v: { at: Date; state: string; by: string }): LeadVisit => ({ at: v.at.toISOString(), state: v.state as LeadVisit['state'], mine: v.by === 'COMPANY' });
/** Asked for in the words of the server too, not only by the database. No company = nothing. */
const mine = (member: AuthMember, company: InCompany | null): Prisma.ProjectLeadWhereInput => (company ? { companyId: company.id, ...(company.role === 'SALES' ? { assignedTo: member.userId } : {}) } : { id: { in: [] } });
/** The ones this member has to look at: his own, and for owner and manager the ones that nobody has. */
const forMe = (member: AuthMember, company: InCompany | null): Prisma.ProjectLeadWhereInput => (company?.role === 'SALES' ? { assignedTo: member.userId } : { OR: [{ assignedTo: member.userId }, { assignedTo: null }] });
