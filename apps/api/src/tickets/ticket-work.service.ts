import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { LIMITS, SUPPORT, supportDue, type TicketCategory, type TicketFileKind, type TicketPriority } from '@aangan/validation';
import { fullPhone } from '../account/phone-change.service.js';
import { actorOf } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, timeId } from '../common/crypto.js';
import { cleanEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Sent } from '../listings/file-keeper.service.js';
import { refuse } from '../listings/listing-refusal.js';
import { TeamTicketsService } from './team-tickets.service.js';
import { TicketFilesService } from './ticket-files.service.js';
import { TicketNewsService } from './ticket-news.service.js';
import { openContact, sealTicket } from './ticket-shapes.js';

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
export interface TicketChange {
  category?: TicketCategory;
  priority?: TicketPriority;
  status?: After;
}

/** The inbox of support: what is done with a ticket. Each step stands in the ticket itself, with who did it, and in the change log. */
@Injectable()
export class TicketWorkService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly tickets: TeamTicketsService,
    private readonly files: TicketFilesService,
    private readonly news: TicketNewsService,
  ) {}

  /** To the member, in the app and by email. Who answers a free ticket has it from then on. */
  async answer(by: AuthMember, id: string, words: string, after: After): Promise<{ messageId: string }> {
    const now = new Date();
    const done = await this.database.run(actorOf(by), async (db) => {
      const ticket = await this.hold(db, id);
      if (!ticket.userId) throw refuse('TICKET_NO_ACCOUNT', HttpStatus.CONFLICT);
      if (ticket.status === 'CLOSED') throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      await db.ticket.update({ where: { id }, data: { ...this.standing(ticket, after, now), assignedTo: ticket.assignedTo ?? by.userId, unread: true } });
      const messageId = await this.say(db, by, id, { wordsEncrypted: sealTicket(this.config.hashSecret, words) }, now);
      if (after === 'SOLVED' && ticket.status !== 'SOLVED') await this.say(db, by, id, { event: 'SOLVED' }, new Date(now.getTime() + 1));
      await this.log(db, by, 'ticket.answer', id, { ticket: ticket.number, to: after });
      return { messageId, userId: ticket.userId, number: ticket.number };
    });
    this.news.toMember(done.userId);
    void this.news.mail(done.userId, { id, number: done.number }, words, after === 'SOLVED');
    return { messageId: done.messageId };
  }

  /** Only for the team. */
  note(by: AuthMember, id: string, words: string): Promise<{ messageId: string }> {
    return this.database.run(actorOf(by), async (db) => {
      const { number } = await this.hold(db, id);
      const messageId = await this.say(db, by, id, { internal: true, wordsEncrypted: sealTicket(this.config.hashSecret, words) });
      await this.log(db, by, 'ticket.note', id, { ticket: number });
      return { messageId };
    });
  }

  async change(by: AuthMember, id: string, { category, priority, status }: TicketChange): Promise<void> {
    const now = new Date();
    const told = await this.database.run(actorOf(by), async (db) => {
      const ticket = await this.hold(db, id);
      if (ticket.status === 'CLOSED') throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      const data: Prisma.TicketUncheckedUpdateInput = {};
      const events: { event: string; detail?: string; internal?: boolean }[] = [];
      if (category && category !== ticket.category) {
        data.category = category;
        events.push({ event: 'CATEGORY', detail: category, internal: true });
      }
      if (priority && priority !== ticket.priority) {
        data.priority = priority;
        // Urgent = the first answer within 2 support hours of his last word.
        if (!ticket.answeredAt) data.dueAt = supportDue(ticket.askedAt, SUPPORT.answer[priority]);
        events.push({ event: 'PRIORITY', detail: priority, internal: true });
      }
      const moved = status && status !== ticket.status ? status : null;
      const open = moved === 'OPEN' && ticket.status === 'SOLVED';
      if (moved) {
        Object.assign(data, moved === 'OPEN' ? { status: 'OPEN', waitsSince: null } : this.standing(ticket, moved, now), { assignedTo: ticket.assignedTo ?? by.userId });
        events.push(moved === 'SOLVED' ? { event: 'SOLVED' } : open ? { event: 'OPENED' } : { event: 'STATUS', detail: moved, internal: true });
        if (moved === 'SOLVED') data.unread = true;
      }
      if (events.length === 0) return null;
      await db.ticket.update({ where: { id }, data });
      for (const [i, event] of events.entries()) await this.say(db, by, id, event, new Date(now.getTime() + i));
      await this.log(db, by, 'ticket.change', id, { ticket: ticket.number, ...(data.category !== undefined && { category }), ...(data.priority !== undefined && { priority }), ...(moved && { to: moved }) });
      return { userId: ticket.userId, number: ticket.number, solved: moved === 'SOLVED', seen: moved === 'SOLVED' || open };
    });
    if (!told?.userId || !told.seen) return;
    this.news.toMember(told.userId);
    if (told.solved) void this.news.mail(told.userId, { id, number: told.number }, null, true);
  }

  /** To himself, back to the pile (null), or, by a Team Lead and Super Admin, to anybody who works on tickets. */
  async assign(by: AuthMember, id: string, to: string | null): Promise<void> {
    const lead = by.role === 'SUPER_ADMIN' || by.rights.includes('tickets.lead');
    if (!lead && to !== null && to !== by.userId) throw refuse('TICKET_PERSON_WRONG', HttpStatus.FORBIDDEN);
    await this.database.run(actorOf(by), async (db) => {
      const ticket = await this.hold(db, id);
      if (ticket.status === 'CLOSED') throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      if (ticket.assignedTo === to) return;
      if (!lead && ticket.assignedTo !== null && ticket.assignedTo !== by.userId) throw refuse('TICKET_TAKEN', HttpStatus.CONFLICT);
      const person = to === null ? null : (await this.tickets.peopleIn(db)).find((p) => p.id === to);
      if (person === undefined) throw refuse('TICKET_PERSON_WRONG', HttpStatus.CONFLICT);
      await this.say(db, by, id, to === null ? { event: 'GIVEN_BACK', internal: true } : { event: 'GIVEN', detail: person?.name ?? '', internal: true });
      await this.log(db, by, 'ticket.assign', id, { ticket: ticket.number, to: person?.name ?? null });
      await db.ticket.update({ where: { id }, data: { assignedTo: to } });
    });
    this.news.toTeam(id);
  }

  /** After a call, a WhatsApp message or an email: the member finds it under "My tickets" like his own. */
  async add(by: AuthMember, ticket: HandTicket): Promise<{ id: string; number: number }> {
    const now = new Date();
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
          dueAt: supportDue(now, SUPPORT.answer[ticket.priority]),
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

  /** "Show number", "Call", "WhatsApp": who asked is written down (owner, 29/12/2026). */
  phone(by: AuthMember, id: string): Promise<{ phone: string }> {
    return this.database.run(actorOf(by), async (db) => {
      const ticket = await this.hold(db, id);
      const user = ticket.userId ? await db.user.findUnique({ where: { id: ticket.userId }, select: { phoneEncrypted: true } }) : null;
      const phone = user?.phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', user.phoneEncrypted) : openContact(this.config.hashSecret, ticket.contactEncrypted)?.phone;
      if (!phone) throw refuse('CUSTOMER_NO_PHONE', HttpStatus.CONFLICT);
      if (ticket.userId) await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: 'member.phone_show', entityType: 'user', entityId: ticket.userId });
      else await this.log(db, by, 'ticket.phone_show', id, { ticket: ticket.number });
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
      () => this.database.run(actorOf(by), room),
      (file) =>
        this.database.run(actorOf(by), async (db) => {
          await room(db);
          await db.ticketFile.create({ data: { ...file, ticketId: id, messageId } });
        }),
    );
  }

  private standing(ticket: { answeredAt: Date | null }, after: After, now: Date) {
    return { status: after, answeredAt: ticket.answeredAt ?? now, waitsSince: after === 'OPEN' ? null : now };
  }

  /** Two of the team at the same moment go one after the other. */
  private async hold(db: Db, id: string) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ticket'), hashtext(${id}))`;
    const row = await db.ticket.findUnique({ where: { id }, select: { number: true, userId: true, contactEncrypted: true, status: true, category: true, priority: true, assignedTo: true, askedAt: true, answeredAt: true } });
    if (!row) throw refuse('TICKET_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  private async say(db: Db, by: AuthMember, ticketId: string, what: { event?: string; detail?: string; internal?: boolean; wordsEncrypted?: string }, at = new Date()): Promise<string> {
    return (await db.ticketMessage.create({ data: { id: timeId(at.getTime()), ticketId, fromId: by.userId, side: 'STAFF', ...what }, select: { id: true } })).id;
  }

  private log(db: Db, by: AuthMember, action: AuditAction, id: string, details: Prisma.InputJsonObject): Promise<void> {
    return writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action, entityType: 'ticket', entityId: id, details });
  }
}
