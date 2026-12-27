import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type EnquirySide, type EnquiryState, type RatingPoint, ratingPoints } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { CaptchaService } from '../captcha/captcha.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import type { Prisma } from '../generated/prisma/client.js';
import { askedBefore } from '../listings/asked-before.js';
import { pageWhere } from '../listings/listing-life.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import type { Names } from '../listings/listing-view.js';
import { openLine, type OpenLine, openLineOf } from '../listings/open-view.js';
import { PerDayService, today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { keysOf, tellWatchers } from '../projects/leads.service.js';

interface Visit {
  at: string;
  /** ASKED = waits for an answer; OFF = one of them said no. */
  state: 'ASKED' | 'AGREED' | 'OFF';
  /** This member proposed the time. */
  mine: boolean;
}
interface EnquiryProject {
  id: string;
  name: string | null;
  city: Names | null;
  area: Names | null;
  cover: string | null;
}
export interface EnquiryLine {
  id: string;
  side: EnquirySide;
  at: string;
  /** The other person; null = the account is not open any more. */
  name: string | null;
  /** null = the property is not there any more, or is changed just now. */
  property: OpenLine | null;
  /** Asked about a project of a builder (Phase 6.5); null = a property, or it is not up any more. */
  project: EnquiryProject | null;
  visit: Visit | null;
  /** How far the owner is; only for him. */
  status: EnquiryState | null;
  /** The owner did not open it yet. */
  fresh: boolean;
  /** The other one is the broker of the owner (Phase 3.9). */
  broker: boolean;
}
export interface EnquiryFull extends EnquiryLine {
  /** Who of the company the number belongs to; only when it was about a project. */
  contact: string | null;
  phone: string | null;
  /** The owner's own note; the other one never learns of it. */
  note: string | null;
  /** The owner's words to everybody who asks. */
  autoReply: string | null;
  /** What this member said about the owner; only for the one who asked. */
  rating: { stars: number; points: RatingPoint[] } | null;
}
/** What waits for this member: new enquiries and visits to answer. */
export interface EnquiryNumbers {
  in: number;
  out: number;
}
interface Filter {
  side: EnquirySide;
  status?: EnquiryState;
  listingId?: string;
}

const ROW = { id: true, listingId: true, projectId: true, fromId: true, toId: true, status: true, openedAt: true, visitAt: true, visitState: true, visitBy: true, createdAt: true } as const satisfies Prisma.EnquirySelect;
type Row = Prisma.EnquiryGetPayload<{ select: typeof ROW }>;
interface Person {
  id: string;
  name: string;
  phone_encrypted: string | null;
  away: boolean;
  auto_reply: string | null;
  broker: boolean;
  contact: string | null;
}
interface ProjectRow extends Omit<EnquiryProject, 'cover'> {
  enquiry: string;
  area_text: string | null;
  cover: string | null;
}

/** Call, WhatsApp, enquiry and visit (V3-4, V3-5, P5; Phase 3.7): the numbers open only between the two people of an enquiry. */
@Injectable()
export class EnquiriesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly captcha: CaptchaService,
    private readonly perDay: PerDayService,
    private readonly live: LiveEvents,
  ) {}

  async ask(member: AuthMember, listingId: string, token: string | undefined): Promise<EnquiryFull> {
    mayAdd(member);
    // Asked before: the same enquiry opens again, without a check and without counting. The owner instead of his broker (or the other way) is asked anew.
    const before = await this.database.run(marketOf(member), (db) => askedBefore(db, member.userId, listingId));
    if (before) return this.one(member, before.id);
    await this.captcha.human(token);
    const most = await this.perDay.most('enquiries');
    const now = new Date();
    const { id, toId } = await this.database.run(marketOf(member), async (db) => {
      // One at a time per member: two taps never make two, and never pass the number of the day.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`enquiries:${member.userId}`}, 0))`;
      const listing = await db.listing.findFirst({ where: { id: listingId, ...pageWhere(now) }, select: { ownerId: true, status: true } });
      if (!listing) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      if (listing.ownerId === member.userId) throw refuse('ENQUIRY_OWN', HttpStatus.CONFLICT);
      if (listing.status !== 'LIVE') throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      const same = await askedBefore(db, member.userId, listingId);
      if (same) return same;
      if ((await db.enquiry.count({ where: { fromId: member.userId, createdAt: { gte: today(now) } } })) >= most) throw refuse('ENQUIRY_DAY_FULL', HttpStatus.CONFLICT);
      return db.enquiry.create({ data: { listingId, fromId: member.userId, toId: listing.ownerId }, select: { id: true, toId: true } });
    });
    this.live.tell(toId, 'enquiries');
    return this.one(member, id);
  }

  /** The same for a project (P2 "Customer inquiry"; Phase 6.5): it goes to the company, which gives it to somebody of its team. */
  async askProject(member: AuthMember, projectId: string, token: string | undefined): Promise<EnquiryFull> {
    mayAdd(member);
    const before = await this.ofProject(member, projectId);
    if (before.id) return this.one(member, before.id);
    await this.captcha.human(token);
    const most = await this.perDay.most('enquiries');
    const now = new Date();
    const id = await this.database.run(marketOf(member), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`enquiries:${member.userId}`}, 0))`;
      const same = await db.enquiry.findFirst({ where: { projectId, fromId: member.userId }, select: { id: true } });
      if (same) return same.id;
      if ((await db.enquiry.count({ where: { fromId: member.userId, createdAt: { gte: today(now) } } })) >= most) throw refuse('ENQUIRY_DAY_FULL', HttpStatus.CONFLICT);
      const me = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { fullName: true, phoneEncrypted: true } });
      const made = await this.toCompany(db, member.userId, projectId);
      // The company finds him by name and number; nobody reads them out of these keys.
      const { keys, customer } = keysOf(this.config.hashSecret, projectId, me.fullName ?? '', me.phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', me.phoneEncrypted)?.replace(/^\+91/, '') ?? null : null);
      await db.$executeRaw`SELECT lead_keys(${made}::uuid, ${keys}::text[], ${customer})`;
      return made;
    });
    await tellWatchers(this.database, this.live, id);
    return this.one(member, id);
  }

  /** The database says to whom it goes, and whether this project takes one (enquiries_people). */
  private async toCompany(db: Db, fromId: string, projectId: string): Promise<string> {
    try {
      return (await db.enquiry.create({ data: { projectId, fromId, toId: fromId }, select: { id: true } })).id;
    } catch (error) {
      if (String(error).includes('takes no enquiry')) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      throw error;
    }
  }

  async ofProject(member: AuthMember, projectId: string): Promise<{ id: string | null }> {
    const row = await this.database.run(marketOf(member), (db) => db.enquiry.findFirst({ where: { projectId, fromId: member.userId }, select: { id: true } }));
    return { id: row?.id ?? null };
  }

  async list(member: AuthMember, { side, status, listingId }: Filter, page: ListQuery): Promise<ListPage<EnquiryLine>> {
    mayAdd(member);
    const where: Prisma.EnquiryWhereInput = { ...(side === 'in' ? { toId: member.userId, status } : { fromId: member.userId }), listingId };
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.enquiry.findMany({ where: { AND: [where, from] }, ...rest, select: ROW }), () => db.enquiry.count({ where }));
      return { ...found, items: (await this.lines(db, member, found.items)).map(({ line }) => line) };
    });
  }

  /** `papers`: so often he asked to see the papers of a project (Phase 7.6). */
  async numbers(member: AuthMember): Promise<EnquiryNumbers & { papers: number; partners: number }> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => ({ ...(await this.waiting(db, member)), papers: await db.lockerDoor.count({ where: { userId: member.userId } }), partners: await db.partnerAsk.count({ where: { fromId: member.userId } }) }));
  }

  private async waiting(db: Db, member: AuthMember): Promise<EnquiryNumbers> {
    const asked = (by: 'FROM' | 'TO') => ({ visitState: 'ASKED', visitBy: by, visitAt: { gt: new Date() } });
    return {
      in: await db.enquiry.count({ where: { toId: member.userId, OR: [{ status: 'NEW', openedAt: null }, asked('FROM')] } }),
      out: await db.enquiry.count({ where: { fromId: member.userId, ...asked('TO') } }),
    };
  }

  /** Visits that are agreed, from this moment on; for the day of a broker (Phase 5.3). */
  async agreed(db: Db, member: AuthMember, from: Date, until: Date, most: number): Promise<EnquiryLine[]> {
    const rows = await db.enquiry.findMany({ where: { toId: member.userId, visitState: 'AGREED', visitAt: { gt: from, lte: until } }, orderBy: [{ visitAt: 'asc' }, { id: 'asc' }], take: most, select: ROW });
    return (await this.lines(db, member, rows)).map(({ line }) => line);
  }

  /** Who asked last about his properties; for the dashboard of a broker (Phase 5.9). */
  async latest(db: Db, member: AuthMember, most: number): Promise<EnquiryLine[]> {
    const rows = await db.enquiry.findMany({ where: { toId: member.userId }, orderBy: { id: 'desc' }, take: most, select: ROW });
    return (await this.lines(db, member, rows)).map(({ line }) => line);
  }

  /** For Home: what waits, the next visits of both sides, and who asked last. */
  async forHome(db: Db, member: AuthMember, most: number, now: Date): Promise<{ waiting: EnquiryNumbers; asked: number; visits: EnquiryLine[]; latest: EnquiryLine[] }> {
    const visits = await db.enquiry.findMany({
      where: { OR: [{ fromId: member.userId }, { toId: member.userId }], visitAt: { gt: now }, visitState: { in: ['ASKED', 'AGREED'] } },
      orderBy: [{ visitAt: 'asc' }, { id: 'asc' }],
      take: most,
      select: ROW,
    });
    const latest = await db.enquiry.findMany({ where: { toId: member.userId, status: { not: 'CLOSED' } }, orderBy: { id: 'desc' }, take: most, select: ROW });
    const lines = (await this.lines(db, member, [...visits, ...latest.filter((l) => !visits.some((v) => v.id === l.id))])).map(({ line }) => line);
    const of = (rows: Row[]) => rows.flatMap((r) => lines.filter((l) => l.id === r.id));
    return { waiting: await this.waiting(db, member), asked: await db.enquiry.count({ where: { fromId: member.userId } }), visits: of(visits), latest: of(latest) };
  }

  async one(member: AuthMember, id: string): Promise<EnquiryFull> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const row = await db.enquiry.findFirst({ where: { id, OR: [{ fromId: member.userId }, { toId: member.userId }] }, select: { ...ROW, noteEncrypted: true } });
      const [found] = row ? await this.lines(db, member, [row]) : [];
      if (!row || !found) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
      const { line, person } = found;
      const rating = line.side === 'out' ? await db.rating.findUnique({ where: { fromId_toId: { fromId: member.userId, toId: row.toId } }, select: { stars: true, points: true } }) : null;
      return {
        ...line,
        contact: person?.contact ?? null,
        phone: person?.phone_encrypted ? decryptText(this.config.hashSecret, 'phone', person.phone_encrypted) : null,
        note: line.side === 'in' && row.noteEncrypted ? decryptText(this.config.hashSecret, 'enquiry-note', row.noteEncrypted) : null,
        autoReply: person?.auto_reply ?? null,
        rating: rating && { stars: rating.stars, points: rating.points as RatingPoint[] },
      };
    });
  }

  /** The owner looked at it: it is not counted as new any more. */
  async opened(member: AuthMember, id: string): Promise<void> {
    await this.asOwner(member, id, { openedAt: new Date() }, { openedAt: null }, true);
  }

  async setStatus(member: AuthMember, id: string, status: EnquiryState): Promise<void> {
    await this.asOwner(member, id, { status });
  }

  async setNote(member: AuthMember, id: string, text: string): Promise<void> {
    await this.asOwner(member, id, { noteEncrypted: text ? encryptText(this.config.hashSecret, 'enquiry-note', text) : null });
  }

  /** Either of them proposes a time; the other one answers. A new time takes the place of the old one. */
  async propose(member: AuthMember, id: string, at: Date): Promise<void> {
    await this.visit(member, id, async (db, row, mine) => {
      const open = row.listingId ? (await db.listing.findFirst({ where: { id: row.listingId, ...pageWhere(new Date()) }, select: { status: true } }))?.status === 'LIVE' : (await projectsOf(db, [id])).length > 0;
      if (!open) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      // A closed enquiry is open again when the other person wants to come and see it.
      const back = mine === 'FROM' && row.status === 'CLOSED' ? { status: 'NEW', openedAt: null } : {};
      return db.enquiry.updateMany({ where: { id }, data: { visitAt: at, visitState: 'ASKED', visitBy: mine, ...back } });
    });
  }

  /** Yes = agreed (only the one who was asked); no = off, by both of them, also after it was agreed. */
  async answer(member: AuthMember, id: string, at: Date, yes: boolean): Promise<void> {
    await this.visit(member, id, (db, _row, mine) =>
      db.enquiry.updateMany({
        where: { id, visitAt: at, ...(yes ? { visitState: 'ASKED', visitBy: mine === 'FROM' ? 'TO' : 'FROM', AND: { visitAt: { gt: new Date() } } } : { visitState: { in: ['ASKED', 'AGREED'] } }) },
        data: { visitState: yes ? 'AGREED' : 'OFF' },
      }),
    );
  }

  /** Stars for the owner, by somebody who asked him (Common p3; Phase 3.8). Said again = the new one counts. */
  async rate(member: AuthMember, id: string, stars: number, points: RatingPoint[]): Promise<void> {
    mayAdd(member);
    const said = { stars, points: ratingPoints(stars).filter((p) => points.includes(p)) };
    await this.database.run(marketOf(member), async (db) => {
      // A company is not rated: whoever of its team answered would get the stars of its owner.
      const row = await db.enquiry.findFirst({ where: { id, fromId: member.userId, projectId: null }, select: { toId: true } });
      if (!row) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
      const people = { fromId: member.userId, toId: row.toId };
      await db.rating.upsert({ where: { fromId_toId: people }, create: { ...people, ...said }, update: said });
    });
  }

  async autoReply(member: AuthMember): Promise<{ text: string | null }> {
    const { autoReply } = await this.database.run(marketOf(member), (db) => db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { autoReply: true } }));
    return { text: autoReply };
  }

  async setAutoReply(member: AuthMember, text: string): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), (db) => db.user.update({ where: { id: member.userId }, data: { autoReply: text || null } }));
  }

  private async asOwner(member: AuthMember, id: string, data: Prisma.EnquiryUpdateManyMutationInput, only: Prisma.EnquiryWhereInput = {}, quiet = false): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(marketOf(member), (db) => db.enquiry.updateMany({ where: { id, toId: member.userId, ...only }, data }));
    if (count === 0 && !quiet) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
  }

  private async visit(member: AuthMember, id: string, change: (db: Db, row: { listingId: string | null; status: string }, mine: 'FROM' | 'TO') => Promise<{ count: number }>): Promise<void> {
    mayAdd(member);
    const { other, project } = await this.database.run(marketOf(member), async (db) => {
      const row = await db.enquiry.findFirst({ where: { id, OR: [{ fromId: member.userId }, { toId: member.userId }] }, select: { fromId: true, toId: true, listingId: true, projectId: true, status: true } });
      if (!row) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
      const mine = row.fromId === member.userId ? 'FROM' : 'TO';
      if ((await change(db, row, mine)).count === 0) throw refuse('VISIT_CHANGED', HttpStatus.CONFLICT);
      return { other: mine === 'FROM' ? row.toId : row.fromId, project: row.projectId !== null };
    });
    if (project) await tellWatchers(this.database, this.live, id);
    else this.live.tell(other, 'enquiries');
  }

  /** The other people and the properties of these rows, two questions for all of them. */
  private async lines(db: Db, member: AuthMember, rows: Row[]): Promise<{ line: EnquiryLine; person: Person | undefined }[]> {
    if (rows.length === 0) return [];
    const people = await db.$queryRaw<Person[]>`SELECT * FROM enquiry_people(${rows.map((r) => r.id)}::uuid[])`;
    const listings = await db.listing.findMany({ where: { id: { in: rows.flatMap((r) => r.listingId ?? []) }, deletedAt: null }, ...openLineOf(member.userId) });
    const asked = rows.filter((r) => r.projectId !== null);
    const projects = asked.length ? await projectsOf(db, asked.map((r) => r.id)) : [];
    return rows.map((r) => {
      const side = r.toId === member.userId ? 'in' : 'out';
      const person = people.find((p) => p.id === r.id);
      const listing = listings.find((l) => l.id === r.listingId);
      const line: EnquiryLine = {
        id: r.id,
        side,
        at: r.createdAt.toISOString(),
        name: person && !person.away ? person.name : null,
        property: listing ? openLine(this.config.hashSecret, member.userId, listing) : null,
        project: projectLine(this.config.hashSecret, projects.find((p) => p.enquiry === r.id)),
        visit: r.visitAt ? { at: r.visitAt.toISOString(), state: r.visitState as Visit['state'], mine: r.visitBy === (side === 'in' ? 'TO' : 'FROM') } : null,
        status: side === 'in' ? (r.status as EnquiryState) : null,
        fresh: side === 'in' && r.status === 'NEW' && r.openedAt === null,
        broker: side === 'out' && person?.broker === true,
      };
      return { line, person };
    });
  }
}

/** The cards of the projects that are up, only for the two sides of these enquiries. */
const projectsOf = (db: Db, ids: string[]) => db.$queryRaw<ProjectRow[]>`SELECT * FROM enquiry_projects(${ids}::uuid[])`;
const projectLine = (secret: string, row: ProjectRow | undefined): EnquiryProject | null =>
  row ? { id: row.id, name: row.name, city: row.city, area: row.area ?? (row.area_text ? { en: row.area_text, hi: null, gu: null } : null), cover: row.cover && fileLink(secret, row.cover, 'small') } : null;
