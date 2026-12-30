import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { LIMITS, supportDue, type TicketCategory, type TicketFileKind, type TicketPriority } from '@aangan/validation';
import { fullPhone } from '../account/phone-change.service.js';
import { actorOf, withTests } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, timeId } from '../common/crypto.js';
import { cleanEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Sent } from '../listings/file-keeper.service.js';
import { TITLE, titleOf } from '../listings/listing-log.js';
import { refuse } from '../listings/listing-refusal.js';
import { SupportRulesService } from '../support/support-rules.service.js';
import { type SentTo, TeamTicketsService } from './team-tickets.service.js';
import { TicketFilesService } from './ticket-files.service.js';
import { TicketNewsService } from './ticket-news.service.js';
import { openContact, sealTicket, standsIn } from './ticket-shapes.js';

/** What a ticket is after an answer: still in work, waits for the member, or solved. */
export const AFTER = ['OPEN', 'WAITING', 'SOLVED'] as const;
export type After = (typeof AFTER)[number];
/** Written down by hand (P7 "Ek inbox"). */
export const BY_HAND = ['CALL', 'WHATSAPP', 'EMAIL'] as const;
export interface HandTicket {
  source: (typeof BY_HAND)[number];
  category: TicketCategory;
  priority: TicketPriority;
  words: string;
  /** The 10 digits, or the email: one of them. */
  phone?: string;
  email?: string;
  /** Of somebody without an account. */
  name?: string;
  solved?: boolean;
}
export interface FeaturedAsk {
  listingId: string;
  source: (typeof BY_HAND)[number];
  words: string;
}
export interface TicketChange {
  category?: TicketCategory;
  priority?: TicketPriority;
  status?: After;
}

const HELD = { id: true, number: true, userId: true, contactEncrypted: true, status: true, category: true, priority: true, assignedTo: true, askedAt: true, answeredAt: true, dueAt: true, escalatedTo: true, isTest: true } as const;
type Held = Prisma.TicketGetPayload<{ select: typeof HELD }>;

/** Who does something with a free ticket has it from then on; one of a test account stays with the test staff. */
const hasIt = (ticket: { assignedTo: string | null; isTest: boolean }, by: AuthMember) => ticket.assignedTo ?? (ticket.isTest && by.role === 'SUPER_ADMIN' ? null : by.userId);

/** The inbox of support: what is done with a ticket. Each step stands in the ticket itself, with who did it, and in the change log. */
@Injectable()
export class TicketWorkService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly tickets: TeamTicketsService,
    private readonly files: TicketFilesService,
    private readonly news: TicketNewsService,
    private readonly support: SupportRulesService,
  ) {}

  /** To the member, in the app and by email. Who answers a free ticket has it from then on. */
  async answer(by: AuthMember, asked: string, words: string, after: After): Promise<{ messageId: string }> {
    const now = new Date();
    const done = await this.database.run(withTests(by), async (db) => {
      const ticket = await this.hold(db, asked);
      const { id } = ticket;
      if (!ticket.userId) throw refuse('TICKET_NO_ACCOUNT', HttpStatus.CONFLICT);
      if (ticket.status === 'CLOSED') throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      await db.ticket.update({ where: { id }, data: { ...this.standing(ticket, after, now), assignedTo: hasIt(ticket, by), unread: true } });
      const messageId = await this.say(db, by, id, { wordsEncrypted: sealTicket(this.config.hashSecret, words) }, now);
      if (after === 'SOLVED' && ticket.status !== 'SOLVED') await this.say(db, by, id, { event: 'SOLVED' }, new Date(now.getTime() + 1));
      await this.log(db, by, 'ticket.answer', id, { ticket: ticket.number, to: after });
      return { id, messageId, userId: ticket.userId, number: ticket.number };
    });
    this.news.toMember(done.userId);
    void this.news.mail(done.userId, { id: done.id, number: done.number }, words, after === 'SOLVED');
    return { messageId: done.messageId };
  }

  /** Only for the team. */
  note(by: AuthMember, asked: string, words: string): Promise<{ messageId: string }> {
    return this.database.run(withTests(by), async (db) => {
      const { id, number } = await this.hold(db, asked);
      const messageId = await this.say(db, by, id, { internal: true, wordsEncrypted: sealTicket(this.config.hashSecret, words) });
      await this.log(db, by, 'ticket.note', id, { ticket: number });
      return { messageId };
    });
  }

  async change(by: AuthMember, asked: string, { category, priority, status }: TicketChange): Promise<void> {
    const now = new Date();
    const { time, answer } = await this.support.current();
    const told = await this.database.run(withTests(by), async (db) => {
      const ticket = await this.hold(db, asked);
      const { id } = ticket;
      // A closed one is opened again first.
      if (ticket.status === 'CLOSED' && (status !== 'OPEN' || category || priority)) throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      const data: Prisma.TicketUncheckedUpdateInput = {};
      const events: { event: string; detail?: string; internal?: boolean }[] = [];
      if (category && category !== ticket.category) {
        data.category = category;
        events.push({ event: 'CATEGORY', detail: category, internal: true });
      }
      if (priority && priority !== ticket.priority) {
        data.priority = priority;
        // Urgent = the first answer within so many support hours of his last word.
        if (!ticket.answeredAt) data.dueAt = supportDue(ticket.askedAt, priority === 'URGENT' ? answer.urgent : answer.normal, time);
        events.push({ event: 'PRIORITY', detail: priority, internal: true });
      }
      const moved = status && status !== ticket.status ? status : null;
      const open = moved === 'OPEN' && (ticket.status === 'SOLVED' || ticket.status === 'CLOSED');
      if (moved) {
        Object.assign(data, moved === 'OPEN' ? { status: 'OPEN', waitsSince: null, closedAt: null } : this.standing(ticket, moved, now), { assignedTo: hasIt(ticket, by) });
        events.push(moved === 'SOLVED' ? { event: 'SOLVED' } : open ? { event: 'OPENED' } : { event: 'STATUS', detail: moved, internal: true });
        if (moved === 'SOLVED') data.unread = true;
      }
      if (events.length === 0) return null;
      await db.ticket.update({ where: { id }, data });
      for (const [i, event] of events.entries()) await this.say(db, by, id, event, new Date(now.getTime() + i));
      await this.log(db, by, 'ticket.change', id, { ticket: ticket.number, ...(data.category !== undefined && { category }), ...(data.priority !== undefined && { priority }), ...(moved && { to: moved }) });
      return { id, userId: ticket.userId, number: ticket.number, solved: moved === 'SOLVED', seen: moved === 'SOLVED' || open };
    });
    if (!told?.userId || !told.seen) return;
    this.news.toMember(told.userId);
    if (told.solved) void this.news.mail(told.userId, { id: told.id, number: told.number }, null, true);
  }

  /** To himself, back to the pile (null), or, by a Team Lead and Super Admin, to anybody who works on tickets. */
  async assign(by: AuthMember, asked: string, to: string | null): Promise<void> {
    const lead = by.role === 'SUPER_ADMIN' || by.rights.includes('tickets.lead');
    if (!lead && to !== null && to !== by.userId) throw refuse('TICKET_PERSON_WRONG', HttpStatus.FORBIDDEN);
    await this.database.run(actorOf(by), async (db) => {
      const ticket = await this.hold(db, asked);
      const { id } = ticket;
      if (ticket.status === 'CLOSED') throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      if (ticket.assignedTo === to) return;
      if (!lead && ticket.assignedTo !== null && ticket.assignedTo !== by.userId) throw refuse('TICKET_TAKEN', HttpStatus.CONFLICT);
      const person = to === null ? null : (await this.tickets.peopleIn(db)).find((p) => p.id === to);
      if (person === undefined) throw refuse('TICKET_PERSON_WRONG', HttpStatus.CONFLICT);
      await this.say(db, by, id, to === null ? { event: 'GIVEN_BACK', internal: true } : { event: 'GIVEN', detail: person?.name ?? '', internal: true });
      await this.log(db, by, 'ticket.assign', id, { ticket: ticket.number, to: person?.name ?? null });
      await db.ticket.update({ where: { id }, data: { assignedTo: to } });
    });
    this.news.toTeam(asked);
  }

  /** A duplicate (P7): what was said in this one stands from now on in the other one of the same person, which goes on. */
  async merge(by: AuthMember, id: string, number: number): Promise<{ id: string }> {
    const now = new Date();
    const done = await this.database.run(withTests(by), async (db) => {
      const into = (await db.ticket.findUnique({ where: { number }, select: { id: true } }))?.id;
      if (!into) throw refuse('TICKET_NOT_SAME', HttpStatus.CONFLICT);
      // Always in the same order, so that two of the team never wait for each other.
      const held = new Map<string, Held>();
      for (const one of [id, into].sort()) held.set(one, await this.hold(db, one));
      const [from, to] = [held.get(id)!, held.get(into)!];
      if (from.id === to.id || from.userId !== to.userId) throw refuse('TICKET_NOT_SAME', HttpStatus.CONFLICT);
      if (from.status === 'CLOSED' || to.status === 'CLOSED') throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      const waits = from.status === 'NEW' || from.status === 'OPEN';
      const has = from.assignedTo && !to.assignedTo ? from.assignedTo : hasIt(to, by);
      await db.ticket.update({
        where: { id: to.id },
        data: {
          assignedTo: has,
          ...(from.escalatedTo && !to.escalatedTo && { escalatedTo: from.escalatedTo, escalatedAt: now }),
          ...(from.priority === 'URGENT' && { priority: 'URGENT' }),
          ...(from.askedAt > to.askedAt && { askedAt: from.askedAt }),
          // Nobody answered either: by the earlier time. He still waits for us in the duplicate: so he does in this one.
          ...(!to.answeredAt && !from.answeredAt && from.dueAt < to.dueAt && { dueAt: from.dueAt }),
          ...(waits && to.status !== 'NEW' && to.status !== 'OPEN' && { status: 'OPEN', waitsSince: null }),
        },
      });
      await db.ticket.updateMany({ where: { mergedIntoId: from.id }, data: { mergedIntoId: to.id, assignedTo: has } });
      await db.ticket.update({ where: { id: from.id }, data: { mergedIntoId: to.id, status: 'CLOSED', closedAt: now, waitsSince: null, assignedTo: has, unread: false } });
      await this.say(db, by, to.id, { event: 'MERGED', detail: String(from.number) }, now);
      await this.log(db, by, 'ticket.merge', to.id, { ticket: to.number, from: from.number });
      return { id: to.id, userId: to.userId };
    });
    if (done.userId) this.news.toMember(done.userId);
    this.news.toTeam(done.id);
    return { id: done.id };
  }

  /** On to Super Admin, or for the developer (P7 "escalate"), with a word why; null = looked at, back to who has it. The ticket itself stays with him. */
  async sendOn(by: AuthMember, id: string, to: SentTo | null, words: string): Promise<void> {
    const ticketId = await this.database.run(withTests(by), async (db) => {
      const ticket = await this.hold(db, id);
      if (ticket.status === 'CLOSED' || ticket.status === 'SOLVED' || (to === null && !ticket.escalatedTo)) throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      await db.ticket.update({
        where: { id: ticket.id },
        data: { escalatedTo: to, escalatedAt: to && new Date(), assignedTo: hasIt(ticket, by), ...(ticket.status === 'NEW' && { status: 'OPEN' }) },
      });
      await this.say(db, by, ticket.id, { event: to ? 'SENT_ON' : 'LOOKED_AT', ...(to && { detail: to }), internal: true, wordsEncrypted: sealTicket(this.config.hashSecret, words) });
      await this.log(db, by, 'ticket.send_on', ticket.id, { ticket: ticket.number, to });
      return ticket.id;
    });
    if (to) this.news.toLeads(ticketId);
    else this.news.toTeam(ticketId);
  }

  /** After a call, a WhatsApp message or an email: the member finds it under "My tickets" like his own. */
  async add(by: AuthMember, ticket: HandTicket): Promise<{ id: string; number: number }> {
    const now = new Date();
    const dueAt = await this.support.due(ticket.priority, now);
    const made = await this.database.run(actorOf(by), async (db) => {
      const member = await this.tickets.find(db, ticket);
      if (!member && (!ticket.name || (!ticket.phone && !ticket.email))) throw refuse('TICKET_PERSON_WRONG', HttpStatus.CONFLICT);
      const contact = { name: ticket.name ?? '', ...(ticket.phone && { phone: `+91${ticket.phone}` }), ...(ticket.email && { email: cleanEmail(ticket.email) }) };
      // On the phone he has been answered already; a message still waits for the first answer.
      const answered = ticket.source === 'CALL' || ticket.solved === true;
      const row = await db.ticket.create({
        data: {
          userId: member?.id ?? null,
          contactEncrypted: member ? null : sealTicket(this.config.hashSecret, JSON.stringify(contact)),
          source: ticket.source,
          category: ticket.category,
          priority: ticket.priority,
          status: ticket.solved ? 'SOLVED' : 'OPEN',
          assignedTo: by.userId,
          dueAt,
          answeredAt: answered ? now : null,
          waitsSince: ticket.solved ? now : null,
          unread: member !== null,
        },
        select: { id: true, number: true },
      });
      await this.say(db, by, row.id, { event: `BY_${ticket.source}`, wordsEncrypted: sealTicket(this.config.hashSecret, ticket.words) }, now);
      if (ticket.solved) await this.say(db, by, row.id, { event: 'SOLVED' }, new Date(now.getTime() + 1));
      await this.log(db, by, 'ticket.add', row.id, { ticket: row.number });
      return { ...row, userId: member?.id ?? null };
    });
    if (made.userId) this.news.toMember(made.userId);
    return { id: made.id, number: made.number };
  }

  /** A member wants his property to be shown as Featured: support only hands it on, Super Admin decides (P7 "Listing"; Phase 9.8). */
  async featured(by: AuthMember, { listingId, source, words }: FeaturedAsk): Promise<{ id: string; number: number }> {
    const now = new Date();
    const dueAt = await this.support.due('NORMAL', now);
    const made = await this.database.run(actorOf(by), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('featured'), hashtext(${listingId}))`;
      const listing = await db.listing.findFirst({ where: { id: listingId, status: 'LIVE', deletedAt: null, owner: { status: { not: 'CLOSED' } } }, select: { id: true, ownerId: true, ...TITLE } });
      if (!listing) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      if ((await db.ticket.count({ where: { listingId, escalatedTo: 'ADMIN', status: { notIn: ['SOLVED', 'CLOSED'] }, messages: { some: { event: 'FEATURED' } } } })) > 0) throw refuse('FEATURED_ASKED', HttpStatus.CONFLICT);
      const row = await db.ticket.create({
        data: { userId: listing.ownerId, listingId, source, category: 'PAYMENT', status: 'OPEN', assignedTo: by.userId, dueAt, answeredAt: now, escalatedTo: 'ADMIN', escalatedAt: now, unread: true },
        select: { id: true, number: true },
      });
      await this.say(db, by, row.id, { event: `BY_${source}`, wordsEncrypted: sealTicket(this.config.hashSecret, words) }, now);
      await this.say(db, by, row.id, { event: 'FEATURED', detail: titleOf(listing), internal: true }, new Date(now.getTime() + 1));
      await this.log(db, by, 'ticket.featured', row.id, { ticket: row.number, property: titleOf(listing) });
      return { ...row, userId: listing.ownerId };
    });
    this.news.toMember(made.userId);
    this.news.toLeads(made.id);
    return { id: made.id, number: made.number };
  }

  /** "Show number", "Call", "WhatsApp": who asked is written down (owner, 29/12/2026). */
  phone(by: AuthMember, asked: string): Promise<{ phone: string }> {
    return this.database.run(withTests(by), async (db) => {
      const ticket = await this.hold(db, asked);
      const user = ticket.userId ? await db.user.findUnique({ where: { id: ticket.userId }, select: { phoneEncrypted: true } }) : null;
      const phone = user?.phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', user.phoneEncrypted) : openContact(this.config.hashSecret, ticket.contactEncrypted)?.phone;
      if (!phone) throw refuse('CUSTOMER_NO_PHONE', HttpStatus.CONFLICT);
      if (ticket.userId) await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: 'member.phone_show', entityType: 'user', entityId: ticket.userId });
      else await this.log(db, by, 'ticket.phone_show', ticket.id, { ticket: ticket.number });
      return { phone: fullPhone(phone) };
    });
  }

  /** A picture or paper with his own words just written. */
  addFile(by: AuthMember, id: string, messageId: string, kind: TicketFileKind, body: Sent): Promise<{ id: string }> {
    const room = async (db: Db) => {
      const message = await db.ticketMessage.findFirst({
        where: { id: messageId, ticketId: id, fromId: by.userId, side: 'STAFF', wordsEncrypted: { not: null }, createdAt: { gte: new Date(Date.now() - 30 * 60_000) } },
        select: { _count: { select: { files: true } } },
      });
      if (!message) throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      if (message._count.files >= LIMITS.ticketFiles) throw refuse('FILES_FULL', HttpStatus.CONFLICT);
    };
    return this.files.store(
      kind,
      body,
      () => this.database.run(withTests(by), room),
      (file) =>
        this.database.run(withTests(by), async (db) => {
          await room(db);
          await db.ticketFile.create({ data: { ...file, ticketId: id, messageId } });
        }),
    );
  }

  private standing(ticket: { answeredAt: Date | null }, after: After, now: Date) {
    return { status: after, answeredAt: ticket.answeredAt ?? now, waitsSince: after === 'OPEN' ? null : now };
  }

  /** Two of the team at the same moment go one after the other. */
  async hold(db: Db, asked: string): Promise<Held> {
    const id = await standsIn(db, asked);
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ticket'), hashtext(${id}))`;
    const row = await db.ticket.findUnique({ where: { id }, select: HELD });
    if (!row) throw refuse('TICKET_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  async say(db: Db, by: AuthMember, ticketId: string, what: { event?: string; detail?: string; internal?: boolean; wordsEncrypted?: string }, at = new Date()): Promise<string> {
    return (await db.ticketMessage.create({ data: { id: timeId(at.getTime()), ticketId, fromId: by.userId, side: 'STAFF', ...what }, select: { id: true } })).id;
  }

  log(db: Db, by: AuthMember, action: AuditAction, id: string, details: Prisma.InputJsonObject): Promise<void> {
    return writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action, entityType: 'ticket', entityId: id, details });
  }
}
