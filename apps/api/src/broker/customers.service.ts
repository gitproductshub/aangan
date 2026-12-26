import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { CustomerVisitState, EnquiryState, ListingPurpose } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { tabWhere } from '../agreements/agreement-state.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { askedKeys } from '../common/search-keys.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { EnquiriesService } from '../enquiries/enquiries.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { undoSince } from '../listings/gone-files.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { openLine, type OpenLine, openLineOf } from '../listings/open-view.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { type CustomerInput, openWords, sealedCustomer, sealWords } from './broker-book.js';

export interface CustomerLine extends CustomerInput {
  id: string;
  type: Names | null;
  status: EnquiryState;
  callAt: string | null;
  at: string;
}
interface CustomerVisit {
  id: string;
  at: string;
  state: CustomerVisitState;
  /** null = another place (`place`), or the property is not there any more. */
  property: OpenLine | null;
  place: string | null;
}
export interface CustomerFull extends CustomerLine {
  callAbout: string | null;
  /** The enquiry on Aangan it was taken from. */
  enquiryId: string | null;
  notes: { id: string; text: string; at: string }[];
  visits: CustomerVisit[];
}
/** What the broker does today: late and today's calls, and the visits of this week, his own and those of enquiries on Aangan. */
export interface BrokerDay {
  calls: { id: string; name: string; phone: string | null; at: string; about: string | null }[];
  /** All of them; `calls` holds the first ones. */
  callsTotal: number;
  visits: { of: 'customer' | 'enquiry'; id: string; name: string | null; at: string; property: OpenLine | null; place: string | null }[];
}
export interface CustomerFilter {
  status?: EnquiryState;
  q?: string;
  /** Only who has to be called today, or should have been. */
  due?: boolean;
}
export interface CallInput {
  /** null = no reminder. */
  at: Date | null;
  about: string | null;
  /** What was said just now; it goes to the notes. */
  note: string | null;
  called: boolean;
}

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
/** So many lines of the day at once, and so many notes and visits of one customer; far more than anybody reads. */
const MOST = 20;
const MOST_OF_ONE = 200;
const ENTRY = { type: true } as const satisfies Prisma.BrokerCustomerInclude;
type Row = Prisma.BrokerCustomerGetPayload<{ include: typeof ENTRY }>;
type VisitRow = Prisma.BrokerVisitGetPayload<object>;
/** The end of this day in India. */
const tonight = (now: Date): Date => new Date(today(now).getTime() + DAY_MS);

/**
 * The customers of a broker (P4 "Lead aur deal"; Phase 5.3): who looks for what, when to call again, what was said, and visits. Every question names him,
 * and the database gives the rows to nobody else (row-level security): no other broker, no staff, no Super Admin.
 */
@Injectable()
export class CustomersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly enquiries: EnquiriesService,
  ) {}

  async list(member: AuthMember, { status, q, due }: CustomerFilter, page: ListQuery): Promise<ListPage<CustomerLine>> {
    mayAdd(member);
    const keys = q ? askedKeys(this.config.hashSecret, q) : [];
    const where: Prisma.BrokerCustomerWhereInput = {
      ...this.here(member),
      status,
      ...(due ? { callAt: { lt: tonight(new Date()) } } : {}),
      // Something was typed that no name can have ("..."): nobody, not everybody.
      ...(q ? (keys.length > 0 ? { searchKeys: { hasEvery: keys } } : { id: { in: [] } }) : {}),
    };
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.brokerCustomer.findMany({ where: { AND: [where, from] }, ...rest, include: ENTRY }), () => db.brokerCustomer.count({ where }));
      return { ...found, items: found.items.map((row) => this.line(row)) };
    });
  }

  /** The number at the menu: calls and visits of today, also the late ones. */
  async number(member: AuthMember): Promise<{ today: number }> {
    mayAdd(member);
    const until = tonight(new Date());
    return this.database.run(marketOf(member), async (db) => ({ today: (await db.brokerCustomer.count({ where: this.dueWhere(member, until) })) + (await db.brokerVisit.count({ where: this.plannedWhere(member, until) })) }));
  }

  async day(member: AuthMember): Promise<BrokerDay> {
    mayAdd(member);
    const now = new Date();
    const week = new Date(now.getTime() + WEEK_MS);
    const due = this.dueWhere(member, tonight(now));
    return this.database.run(marketOf(member), async (db) => {
      const calls = await db.brokerCustomer.findMany({ where: due, orderBy: [{ callAt: 'asc' }, { id: 'asc' }], take: MOST });
      const callsTotal = calls.length < MOST ? calls.length : await db.brokerCustomer.count({ where: due });
      const own = await db.brokerVisit.findMany({ where: this.plannedWhere(member, week), orderBy: [{ at: 'asc' }, { id: 'asc' }], take: MOST, include: { customer: { select: { id: true, nameEncrypted: true } } } });
      const properties = await this.properties(db, member, own);
      const asked = await this.enquiries.agreed(db, member, now, week, MOST);
      const visits: BrokerDay['visits'] = [
        ...own.map((v) => ({ of: 'customer' as const, id: v.customer.id, name: this.open(v.customer.nameEncrypted), at: v.at.toISOString(), property: properties.get(v.listingId ?? '') ?? null, place: this.open(v.placeEncrypted) })),
        ...asked.flatMap((e) => (e.visit ? [{ of: 'enquiry' as const, id: e.id, name: e.name, at: e.visit.at, property: e.property, place: null }] : [])),
      ].sort((a, b) => a.at.localeCompare(b.at));
      return { calls: calls.map((c) => ({ id: c.id, name: this.open(c.nameEncrypted) ?? '', phone: this.open(c.phoneEncrypted), at: (c.callAt ?? now).toISOString(), about: this.open(c.callAboutEncrypted) })), callsTotal, visits: visits.slice(0, MOST) };
    });
  }

  /** What he may show: his own Live property and what owners gave him by agreement. */
  async places(member: AuthMember): Promise<OpenLine[]> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const rows = await db.listing.findMany({ where: await this.mayShow(db, member), orderBy: { id: 'desc' }, take: MOST_OF_ONE, ...openLineOf(member.userId) });
      return rows.map((row) => openLine(this.config.hashSecret, member.userId, row));
    });
  }

  async one(member: AuthMember, id: string): Promise<CustomerFull> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const row = await db.brokerCustomer.findFirst({
        where: { id, ...this.here(member) },
        include: { ...ENTRY, notes: { orderBy: { id: 'desc' }, take: MOST_OF_ONE }, visits: { orderBy: [{ at: 'desc' }, { id: 'desc' }], take: MOST_OF_ONE } },
      });
      if (!row) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
      const properties = await this.properties(db, member, row.visits);
      return {
        ...this.line(row),
        callAbout: this.open(row.callAboutEncrypted),
        enquiryId: row.enquiryId,
        notes: row.notes.map((n) => ({ id: n.id, text: this.open(n.textEncrypted) ?? '', at: n.createdAt.toISOString() })),
        visits: row.visits.map((v) => ({ id: v.id, at: v.at.toISOString(), state: v.state as CustomerVisitState, property: properties.get(v.listingId ?? '') ?? null, place: this.open(v.placeEncrypted) })),
      };
    });
  }

  /** `known` = this number is in his list already: that one opens, nothing is written twice. */
  async add(member: AuthMember, input: CustomerInput): Promise<{ id: string; known: boolean }> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => this.keep(db, member, input, null));
  }

  /** Somebody who asked on Aangan becomes a customer with one tap: name, number and what the property was. */
  async fromEnquiry(member: AuthMember, enquiryId: string): Promise<{ id: string; known: boolean }> {
    const asked = await this.enquiries.one(member, enquiryId);
    if (asked.side !== 'in' || !asked.name) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
    const { name, phone, property } = asked;
    const wanted = { purpose: property?.purpose ?? 'SELL', typeId: property?.typeId ?? null, areaText: null, bhk: property?.bhk ?? null, max: null };
    return this.database.run(marketOf(member), (db) => this.keep(db, member, { name, phone: phone?.slice(-10) ?? null, ...wanted }, enquiryId));
  }

  /** Is the one who asked in his list already? */
  async ofEnquiry(member: AuthMember, enquiryId: string): Promise<{ id: string | null }> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => ({ id: (await db.brokerCustomer.findFirst({ where: { enquiryId, ...this.here(member) }, select: { id: true } }))?.id ?? null }));
  }

  async change(member: AuthMember, id: string, input: CustomerInput): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      await this.typeThere(db, input.typeId);
      await this.changed(db, member, id, sealedCustomer(this.config.hashSecret, input));
    });
  }

  async setStatus(member: AuthMember, id: string, status: EnquiryState): Promise<void> {
    mayAdd(member);
    // Closed: nothing reminds of him any more.
    await this.database.run(marketOf(member), (db) => this.changed(db, member, id, { status, ...(status === 'CLOSED' ? { callAt: null, callAboutEncrypted: null } : {}) }));
  }

  /** "Called": what was said, and when to call again. Or only the reminder. */
  async call(member: AuthMember, id: string, { at, about, note, called }: CallInput): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      await this.changed(db, member, id, { callAt: at, callAboutEncrypted: at && about ? this.seal(about) : null });
      if (note) await db.brokerCustomerNote.create({ data: { brokerId: member.userId, customerId: id, textEncrypted: this.seal(note) } });
      if (called) await this.spoken(db, member, id);
    });
  }

  async note(member: AuthMember, id: string, text: string, noteId?: string): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      await this.changed(db, member, id, {});
      const data = { textEncrypted: this.seal(text) };
      if (!noteId) return void (await db.brokerCustomerNote.create({ data: { brokerId: member.userId, customerId: id, ...data } }));
      const { count } = await db.brokerCustomerNote.updateMany({ where: { id: noteId, customerId: id, brokerId: member.userId }, data });
      if (count === 0) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
    });
  }

  async visit(member: AuthMember, id: string, at: Date, where: { listingId: string | null; place: string | null }): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      await this.changed(db, member, id, {});
      const { listingId } = where;
      if (listingId && !(await db.listing.findFirst({ where: { AND: [{ id: listingId }, await this.mayShow(db, member)] }, select: { id: true } }))) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      await db.brokerVisit.create({ data: { brokerId: member.userId, customerId: id, at, listingId, placeEncrypted: !listingId && where.place ? this.seal(where.place) : null } });
    });
  }

  /** Done, called off, or planned again after a wrong tap. */
  async setVisit(member: AuthMember, id: string, visitId: string, state: CustomerVisitState): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      await this.changed(db, member, id, {});
      const { count } = await db.brokerVisit.updateMany({ where: { id: visitId, customerId: id, brokerId: member.userId }, data: { state } });
      if (count === 0) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
      if (state === 'DONE') await this.spoken(db, member, id);
    });
  }

  /** Gone from his list at once; "Undo" brings him back. What is older than "Undo" leaves the database with the next one. */
  async remove(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      await db.brokerCustomer.deleteMany({ where: { brokerId: member.userId, deletedAt: { lt: undoSince() } } });
      await this.changed(db, member, id, { deletedAt: new Date() });
    });
  }

  async restore(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(marketOf(member), (db) => db.brokerCustomer.updateMany({ where: { id, brokerId: member.userId, deletedAt: { gte: undoSince() } }, data: { deletedAt: null } }));
    if (count === 0) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
  }

  private readonly here = (member: AuthMember) => ({ brokerId: member.userId, deletedAt: null });
  private readonly dueWhere = (member: AuthMember, until: Date): Prisma.BrokerCustomerWhereInput => ({ ...this.here(member), callAt: { lt: until } });
  private readonly plannedWhere = (member: AuthMember, until: Date): Prisma.BrokerVisitWhereInput => ({ brokerId: member.userId, state: 'PLANNED', at: { lt: until }, customer: { deletedAt: null } });

  private async mayShow(db: Db, member: AuthMember): Promise<Prisma.ListingWhereInput> {
    const given = await db.agreement.findMany({ where: tabWhere('active', member.userId, new Date()), select: { listingId: true } });
    return { status: 'LIVE', deletedAt: null, OR: [{ ownerId: member.userId }, { id: { in: given.flatMap((a) => a.listingId ?? []) } }] };
  }

  private async keep(db: Db, member: AuthMember, input: CustomerInput, enquiryId: string | null): Promise<{ id: string; known: boolean }> {
    // One at a time per broker: two taps never write the same person twice.
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`customers:${member.userId}`}, 0))`;
    const keys = input.phone ? askedKeys(this.config.hashSecret, input.phone) : [];
    const same = { OR: [...(enquiryId ? [{ enquiryId }] : []), ...(keys.length > 0 ? [{ searchKeys: { hasEvery: keys } }] : [])] };
    const known = same.OR.length > 0 ? await db.brokerCustomer.findFirst({ where: { ...this.here(member), ...same }, select: { id: true, enquiryId: true } }) : null;
    if (known) {
      if (enquiryId && !known.enquiryId) await this.changed(db, member, known.id, { enquiryId });
      return { id: known.id, known: true };
    }
    await this.typeThere(db, input.typeId);
    const { id } = await db.brokerCustomer.create({ data: { brokerId: member.userId, enquiryId, ...sealedCustomer(this.config.hashSecret, input) }, select: { id: true } });
    return { id, known: false };
  }

  private async typeThere(db: Db, typeId: string | null): Promise<void> {
    if (typeId && !(await db.listEntry.findFirst({ where: { id: typeId, kind: 'PROPERTY' }, select: { id: true } }))) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
  }

  private async changed(db: Db, member: AuthMember, id: string, data: Prisma.BrokerCustomerUncheckedUpdateManyInput): Promise<void> {
    const { count } = await db.brokerCustomer.updateMany({ where: { id, ...this.here(member) }, data });
    if (count === 0) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
  }

  /** They spoke: he is not new any more, without a tap. */
  private async spoken(db: Db, member: AuthMember, id: string): Promise<void> {
    await db.brokerCustomer.updateMany({ where: { id, ...this.here(member), status: 'NEW' }, data: { status: 'CONTACTED' } });
  }

  private readonly seal = (text: string): string => sealWords(this.config.hashSecret, text);
  private readonly open = (sealed: string | null): string | null => openWords(this.config.hashSecret, sealed);

  private line(row: Row): CustomerLine {
    return {
      id: row.id,
      name: this.open(row.nameEncrypted) ?? '',
      phone: this.open(row.phoneEncrypted),
      purpose: row.purpose as ListingPurpose,
      typeId: row.typeId,
      type: row.type && names(row.type),
      areaText: row.areaText,
      bhk: row.bhk,
      max: row.max === null ? null : Number(row.max),
      status: row.status as EnquiryState,
      callAt: row.callAt?.toISOString() ?? null,
      at: row.createdAt.toISOString(),
    };
  }

  /** The properties of these visits, one question for all of them. */
  private async properties(db: Db, member: AuthMember, visits: VisitRow[]): Promise<Map<string, OpenLine>> {
    const ids = visits.flatMap((v) => v.listingId ?? []);
    if (ids.length === 0) return new Map();
    const rows = await db.listing.findMany({ where: { id: { in: ids }, deletedAt: null }, ...openLineOf(member.userId) });
    return new Map(rows.map((row) => [row.id, openLine(this.config.hashSecret, member.userId, row)]));
  }
}
