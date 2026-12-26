import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type EnquirySide, type EnquiryState, type RatingPoint, ratingPoints } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { CaptchaService } from '../captcha/captcha.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { askedBefore } from '../listings/asked-before.js';
import { pageWhere } from '../listings/listing-life.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { openLine, type OpenLine, openLineOf } from '../listings/open-view.js';
import { PerDayService, today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';

interface Visit {
  at: string;
  /** ASKED = waits for an answer; OFF = one of them said no. */
  state: 'ASKED' | 'AGREED' | 'OFF';
  /** This member proposed the time. */
  mine: boolean;
}
export interface EnquiryLine {
  id: string;
  side: EnquirySide;
  at: string;
  /** The other person; null = the account is not open any more. */
  name: string | null;
  /** null = the property is not there any more, or is changed just now. */
  property: OpenLine | null;
  visit: Visit | null;
  /** How far the owner is; only for him. */
  status: EnquiryState | null;
  /** The owner did not open it yet. */
  fresh: boolean;
  /** The other one is the broker of the owner (Phase 3.9). */
  broker: boolean;
}
export interface EnquiryFull extends EnquiryLine {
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

const ROW = { id: true, listingId: true, fromId: true, toId: true, status: true, openedAt: true, visitAt: true, visitState: true, visitBy: true, createdAt: true } as const satisfies Prisma.EnquirySelect;
type Row = Prisma.EnquiryGetPayload<{ select: typeof ROW }>;
interface Person {
  id: string;
  name: string;
  phone_encrypted: string | null;
  away: boolean;
  auto_reply: string | null;
  broker: boolean;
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

  async list(member: AuthMember, { side, status, listingId }: Filter, page: ListQuery): Promise<ListPage<EnquiryLine>> {
    mayAdd(member);
    const where: Prisma.EnquiryWhereInput = { ...(side === 'in' ? { toId: member.userId, status } : { fromId: member.userId }), listingId };
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.enquiry.findMany({ where: { AND: [where, from] }, ...rest, select: ROW }), () => db.enquiry.count({ where }));
      return { ...found, items: (await this.lines(db, member, found.items)).map(({ line }) => line) };
    });
  }

  async numbers(member: AuthMember): Promise<EnquiryNumbers> {
    mayAdd(member);
    return this.database.run(marketOf(member), (db) => this.waiting(db, member));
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
      const listing = await db.listing.findFirst({ where: { id: row.listingId, ...pageWhere(new Date()) }, select: { status: true } });
      if (listing?.status !== 'LIVE') throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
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
      const row = await db.enquiry.findFirst({ where: { id, fromId: member.userId }, select: { toId: true } });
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

  private async visit(member: AuthMember, id: string, change: (db: Db, row: { listingId: string; status: string }, mine: 'FROM' | 'TO') => Promise<{ count: number }>): Promise<void> {
    mayAdd(member);
    const other = await this.database.run(marketOf(member), async (db) => {
      const row = await db.enquiry.findFirst({ where: { id, OR: [{ fromId: member.userId }, { toId: member.userId }] }, select: { fromId: true, toId: true, listingId: true, status: true } });
      if (!row) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
      const mine = row.fromId === member.userId ? 'FROM' : 'TO';
      if ((await change(db, row, mine)).count === 0) throw refuse('VISIT_CHANGED', HttpStatus.CONFLICT);
      return mine === 'FROM' ? row.toId : row.fromId;
    });
    this.live.tell(other, 'enquiries');
  }

  /** The other people and the properties of these rows, two questions for all of them. */
  private async lines(db: Db, member: AuthMember, rows: Row[]): Promise<{ line: EnquiryLine; person: Person | undefined }[]> {
    if (rows.length === 0) return [];
    const people = await db.$queryRaw<Person[]>`SELECT * FROM enquiry_people(${rows.map((r) => r.id)}::uuid[])`;
    const listings = await db.listing.findMany({ where: { id: { in: rows.map((r) => r.listingId) }, deletedAt: null }, ...openLineOf(member.userId) });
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
        visit: r.visitAt ? { at: r.visitAt.toISOString(), state: r.visitState as Visit['state'], mine: r.visitBy === (side === 'in' ? 'TO' : 'FROM') } : null,
        status: side === 'in' ? (r.status as EnquiryState) : null,
        fresh: side === 'in' && r.status === 'NEW' && r.openedAt === null,
        broker: side === 'out' && person?.broker === true,
      };
      return { line, person };
    });
  }
}
