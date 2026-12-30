import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isPrivatePage, LIMITS, pageForSupport, type PersonComplaint, type TicketCategory, type TicketFileKind, type TicketState } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { deviceKind, deviceLabel } from '../auth/device.js';
import { timeId } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { FileSize } from '../files/file-links.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Sent } from '../listings/file-keeper.service.js';
import { refuse } from '../listings/listing-refusal.js';
import { today } from '../listings/per-day.service.js';
import { SupportRulesService } from '../support/support-rules.service.js';
import { type OpenedFile, TicketFilesService } from './ticket-files.service.js';
import { TicketNewsService } from './ticket-news.service.js';
import { openTicket, sealTicket, standsIn, ticketFile, type TicketFileLine } from './ticket-shapes.js';

/** What one member may send in a day (V5-24): enough for a bad day, too little to fill the inbox. */
const MOST_A_DAY = { tickets: 10, replies: 40, files: 20 };
/** Pictures are added right after the words went out. */
const FILES_FOR_MS = 30 * 60_000;
const PREVIEW = 140;
const LISTING_IN = /^\/(?:app\/listings|property)\/(?:[a-z0-9-]*-)?([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:\/|$)/;

export interface NewTicket {
  category: TicketCategory;
  words: string;
  /** Where he was, as the browser says it: made safe here. */
  page?: string;
  errorCode?: string;
  appVersion?: string;
  /** From the error screen with one tap. */
  fromError?: boolean;
  /** Of the kind MEMBER: about whom (somebody he knows, or left out) and what. */
  complaint?: { kind: PersonComplaint; aboutId?: string };
}
/** Whom he can complain about: people of his enquiries; and whether he sees stars of his own. */
export interface KnownPeople {
  people: { id: string; name: string; role: string }[];
  stars: boolean;
}
export interface MyTicketLine {
  id: string;
  number: number;
  category: TicketCategory;
  status: TicketState;
  /** An answer that he has not seen. */
  unread: boolean;
  words: string;
  stars: number | null;
  at: string;
  /** The last thing that was said. */
  lastAt: string;
}
export interface TicketWord {
  id: string;
  /** false = Aangan. */
  mine: boolean;
  words: string | null;
  event: string | null;
  detail: string | null;
  files: TicketFileLine[];
  at: string;
}
export interface MyTicketFull extends Omit<MyTicketLine, 'words' | 'lastAt'> {
  list: TicketWord[];
  /** Pictures may be added (not of a ticket from a private page). */
  pictures: boolean;
  /** Not answered yet: by then. */
  answerBy: string | null;
}

/** "Problem batao" and "Mere tickets" (Common p4 "Madad aur Support"; Phase 9.2). Every step is his own ticket, checked here and once more by the database. */
@Injectable()
export class MyTicketsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly files: TicketFilesService,
    private readonly news: TicketNewsService,
    private readonly support: SupportRulesService,
  ) {}

  async add(member: AuthMember, ticket: NewTicket, agent: { userAgent?: string; mobile?: string }): Promise<{ id: string; number: number; messageId: string; answerBy: string }> {
    const now = new Date();
    // A kind that Super Admin switched off meanwhile: it comes in as "something else", nothing is lost.
    const { kinds } = await this.support.current();
    const category = kinds.off.includes(ticket.category) ? 'OTHER' : ticket.category;
    const priority = await this.support.priorityOf(category);
    const dueAt = await this.support.due(priority, now);
    const made = await this.database.run(actorOf(member), async (db) => {
      await this.hold(db, member);
      if ((await db.ticket.count({ where: { userId: member.userId, createdAt: { gte: today(now) } } })) >= MOST_A_DAY.tickets) throw refuse('TICKET_DAY_FULL', HttpStatus.TOO_MANY_REQUESTS);
      const row = await db.ticket.create({
        data: {
          userId: member.userId,
          source: ticket.fromError ? 'ERROR' : 'APP',
          category,
          priority,
          screen: pageForSupport(ticket.page),
          listingId: await this.listing(db, ticket.page),
          errorCode: ticket.errorCode ?? null,
          device: `${deviceLabel(agent.userAgent)}, ${deviceKind(agent.userAgent, agent.mobile) === 'PHONE' ? 'phone' : 'computer'}`,
          appVersion: ticket.appVersion ?? null,
          dueAt,
        },
        select: { id: true, number: true },
      });
      const { id: messageId } = await this.say(db, member, row.id, ticket.words);
      if (ticket.category === 'MEMBER') await this.complain(db, member, row.id, ticket);
      return { ...row, messageId };
    });
    this.news.toTeam(made.id);
    return { ...made, answerBy: dueAt.toISOString() };
  }

  people(member: AuthMember): Promise<KnownPeople> {
    return this.database.run(actorOf(member), async (db) => {
      const people = await db.$queryRaw<KnownPeople['people']>`SELECT id::text, name, role FROM app_known_people()`;
      const [row] = await db.$queryRaw<{ stars: boolean }[]>`SELECT app_has_stars() AS stars`;
      return { people, stars: row?.stars ?? false };
    });
  }

  /** The same words as a complaint, for who works on those (P7 "Complaint aur report"). He never reads that row: the answer comes in his ticket. */
  private async complain(db: Db, member: AuthMember, ticketId: string, { complaint, words }: NewTicket): Promise<void> {
    if (!complaint) throw refuse('COMPLAINT_NOBODY', HttpStatus.BAD_REQUEST);
    const { people, stars } = { people: await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM app_known_people()`, stars: (await db.$queryRaw<{ stars: boolean }[]>`SELECT app_has_stars() AS stars`)[0]?.stars };
    if (complaint.kind === 'RATING' ? !stars : complaint.aboutId && !people.some((p) => p.id === complaint.aboutId)) throw refuse('COMPLAINT_NOBODY', HttpStatus.CONFLICT);
    // No row comes back: he may write one, not read it.
    await db.complaint.createMany({ data: [{ id: timeId(), kind: complaint.kind, fromId: member.userId, aboutId: complaint.kind === 'RATING' ? null : complaint.aboutId, ticketId, words: sealTicket(this.config.hashSecret, words) }] });
  }

  list(member: AuthMember, page: ListQuery): Promise<ListPage<MyTicketLine>> {
    // A duplicate goes on in the other one.
    const where = { userId: member.userId, mergedIntoId: null };
    return this.database.run(actorOf(member), async (db) => {
      const found = await readListPage(
        member.role,
        page,
        'desc',
        ({ where: from, ...rest }) => db.ticket.findMany({ where: { AND: [where, from] }, ...rest, include: { messages: { where: { internal: false, wordsEncrypted: { not: null } }, orderBy: { id: 'desc' }, take: 1 } } }),
        () => db.ticket.count({ where }),
      );
      return {
        ...found,
        items: found.items.map((t) => ({ ...this.head(t), words: (openTicket(this.config.hashSecret, t.messages[0]?.wordsEncrypted ?? null) ?? '').slice(0, PREVIEW), lastAt: (t.messages[0]?.createdAt ?? t.createdAt).toISOString() })),
      };
    });
  }

  /** So many answers wait to be read. */
  unread(member: AuthMember): Promise<number> {
    return this.database.run(actorOf(member), (db) => db.ticket.count({ where: { userId: member.userId, unread: true } }));
  }

  one(member: AuthMember, asked: string): Promise<MyTicketFull> {
    return this.database.run(actorOf(member), async (db) => {
      const id = await standsIn(db, asked);
      const row = await db.ticket.findFirst({ where: { id, userId: member.userId } });
      if (!row) throw refuse('TICKET_GONE', HttpStatus.NOT_FOUND);
      const messages = await db.ticketMessage.findMany({ where: { internal: false, ticket: { userId: member.userId, OR: [{ id }, { mergedIntoId: id }] } }, orderBy: { id: 'asc' }, include: { files: { orderBy: { id: 'asc' } } } });
      return {
        ...this.head(row),
        list: messages.map((m) => ({
          id: m.id,
          mine: m.side === 'MEMBER',
          words: openTicket(this.config.hashSecret, m.wordsEncrypted),
          event: m.event,
          detail: m.detail,
          files: m.files.map((f) => ticketFile(`my-tickets/${m.ticketId}`, f)),
          at: m.createdAt.toISOString(),
        })),
        pictures: !isPrivatePage(row.screen ?? ''),
        answerBy: row.answeredAt || row.status === 'SOLVED' || row.status === 'CLOSED' ? null : row.dueAt.toISOString(),
      };
    });
  }

  async seen(member: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(member), (db) => db.ticket.updateMany({ where: { id, userId: member.userId, unread: true }, data: { unread: false } }));
  }

  /** Writing to a solved or closed ticket opens it again (owner, 28/12/2026), and the clock for the answer starts anew. */
  async reply(member: AuthMember, asked: string, words: string): Promise<{ messageId: string }> {
    const now = new Date();
    const dueAt = await this.support.due('NORMAL', now);
    const said = await this.database.run(actorOf(member), async (db) => {
      const { id, status } = await this.own(db, member, asked);
      if ((await db.ticketMessage.count({ where: { fromId: member.userId, side: 'MEMBER', createdAt: { gte: today(now) } } })) >= MOST_A_DAY.replies) throw refuse('TICKET_DAY_FULL', HttpStatus.TOO_MANY_REQUESTS);
      const over = status === 'SOLVED' || status === 'CLOSED';
      await db.ticket.update({
        where: { id },
        data: { askedAt: now, unread: false, waitsSince: null, ...(status !== 'NEW' && { status: 'OPEN' }), ...(over && { closedAt: null, answeredAt: null, dueAt }) },
      });
      // Its place is before the words, also within the same millisecond.
      if (over) await db.ticketMessage.create({ data: { id: timeId(now.getTime() - 1), ticketId: id, fromId: member.userId, side: 'MEMBER', event: 'REOPENED' } });
      return { id, messageId: (await this.say(db, member, id, words)).id };
    });
    this.news.toTeam(said.id);
    return { messageId: said.messageId };
  }

  /** "Did this help?": once, when it is solved. */
  rate(member: AuthMember, asked: string, stars: number, words: string | undefined): Promise<void> {
    return this.database.run(actorOf(member), async (db) => {
      const row = await this.own(db, member, asked);
      const { id } = row;
      if (row.stars !== null || (row.status !== 'SOLVED' && row.status !== 'CLOSED')) throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      await db.ticket.update({ where: { id }, data: { stars, starsAt: new Date(), unread: false } });
      await db.ticketMessage.create({ data: { ticketId: id, fromId: member.userId, side: 'MEMBER', event: 'RATED', detail: String(stars), wordsEncrypted: words ? sealTicket(this.config.hashSecret, words) : null } });
    });
  }

  addFile(member: AuthMember, id: string, messageId: string, kind: TicketFileKind, body: Sent): Promise<{ id: string }> {
    const room = async (db: Db) => {
      const { screen } = await this.own(db, member, id);
      if (isPrivatePage(screen ?? '')) throw refuse('TICKET_NO_PICTURE', HttpStatus.CONFLICT);
      const since = new Date(Date.now() - FILES_FOR_MS);
      const message = await db.ticketMessage.findFirst({ where: { id: messageId, ticketId: id, fromId: member.userId, side: 'MEMBER', wordsEncrypted: { not: null }, createdAt: { gte: since } }, select: { id: true, _count: { select: { files: true } } } });
      if (!message) throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      if (message._count.files >= LIMITS.ticketFiles) throw refuse('FILES_FULL', HttpStatus.CONFLICT);
      const mine: Prisma.TicketFileWhereInput = { message: { fromId: member.userId }, createdAt: { gte: today(new Date()) } };
      if ((await db.ticketFile.count({ where: mine })) >= MOST_A_DAY.files) throw refuse('FILES_TOO_MANY', HttpStatus.TOO_MANY_REQUESTS);
    };
    return this.files.store(
      kind,
      body,
      () => this.database.run(actorOf(member), room),
      (file) =>
        this.database.run(actorOf(member), async (db) => {
          // Once more: several files come at the same time.
          await room(db);
          await db.ticketFile.create({ data: { ...file, ticketId: id, messageId } });
        }),
    );
  }

  async openFile(member: AuthMember, id: string, fileId: string, size: FileSize): Promise<OpenedFile> {
    const row = await this.database.run(actorOf(member), (db) => db.ticketFile.findFirst({ where: { id: fileId, ticket: { id, userId: member.userId }, message: { internal: false } }, select: { id: true, kind: true } }));
    if (!row) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
    return this.files.open(row, size);
  }

  private head(t: { id: string; number: number; category: string; status: string; unread: boolean; stars: number | null; createdAt: Date }) {
    return { id: t.id, number: t.number, category: t.category as TicketCategory, status: t.status as TicketState, unread: t.unread, stars: t.stars, at: t.createdAt.toISOString() };
  }

  private say(db: Db, member: AuthMember, ticketId: string, words: string): Promise<{ id: string }> {
    return db.ticketMessage.create({ data: { ticketId, fromId: member.userId, side: 'MEMBER', wordsEncrypted: sealTicket(this.config.hashSecret, words) }, select: { id: true } });
  }

  /** One after the other, so that many at the same moment cannot get past the limits. */
  private hold(db: Db, member: AuthMember): Promise<number> {
    return db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tickets'), hashtext(${member.userId}))`;
  }

  private async own(db: Db, member: AuthMember, asked: string) {
    await this.hold(db, member);
    const row = await db.ticket.findFirst({ where: { id: await standsIn(db, asked), userId: member.userId }, select: { id: true, status: true, stars: true, screen: true } });
    if (!row) throw refuse('TICKET_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  /** The property he was looking at: his own, or one that everybody sees. */
  private async listing(db: Db, page: string | undefined): Promise<string | null> {
    const id = LISTING_IN.exec(page ?? '')?.[1];
    const row = id && (await db.listing.findFirst({ where: { id, deletedAt: null }, select: { id: true } }));
    return row ? row.id : null;
  }
}
