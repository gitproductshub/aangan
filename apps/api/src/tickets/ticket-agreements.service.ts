import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { actorOf, type MemberRole, withTests } from '../admin/members.service.js';
import type { AgreementRecord, RECORD } from '../agreements/agreement-view.js';
import { AgreementRulesService } from '../agreements/agreement-rules.service.js';
import { agreementRecord, numberText } from '../agreements/agreement-view.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import { TicketNewsService } from './ticket-news.service.js';
import { sealTicket } from './ticket-shapes.js';
import { TicketWorkService } from './ticket-work.service.js';

type Row = Prisma.AgreementGetPayload<{ include: typeof RECORD }>;
interface Side {
  name: string;
  role: MemberRole;
  city: string | null;
}
/** The record as staff read it: no phone, no email, no address; `property` null = private, or a customer's wish. */
export interface AgreementForStaff extends Omit<AgreementRecord, 'property'> {
  property: AgreementRecord['property'] | null;
  from: Side;
  to: Side;
}
const DATES = ['answerBy', 'validUntil', 'acceptedAt', 'endedAt', 'createdAt', 'at', 'termsAt', 'moneyAt'];

/** The record of an agreement in a dispute (V4-6; Phase 9.11): staff ask in the ticket, Super Admin says yes for that one, and every look is written down. */
@Injectable()
export class TicketAgreementsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly work: TicketWorkService,
    private readonly news: TicketNewsService,
    private readonly rules: AgreementRulesService,
  ) {}

  /** The ticket goes on to Super Admin with it. Only an agreement of the member who wrote the ticket; the answer never says why not. */
  async ask(by: AuthMember, id: string, number: number, words: string): Promise<void> {
    const ticketId = await this.database.run(actorOf(by), async (db) => {
      const ticket = await this.work.hold(db, id);
      if (ticket.status === 'CLOSED' || ticket.status === 'SOLVED' || ticket.escalatedTo) throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      const [found] = await db.$queryRaw<{ id: string | null }[]>`SELECT app_agreement_of(${ticket.id}::uuid, ${number}::int)::text AS id`;
      if (!found?.id) throw refuse('AGREEMENT_NOT_HIS', HttpStatus.CONFLICT);
      if ((await db.agreementAsk.count({ where: { agreementId: found.id, allowed: true, ticket: { OR: [{ id: ticket.id }, { mergedIntoId: ticket.id }] } } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      await db.agreementAsk.create({ data: { ticketId: ticket.id, agreementId: found.id, number, askedBy: by.userId } });
      await db.ticket.update({ where: { id: ticket.id }, data: { escalatedTo: 'ADMIN', escalatedAt: new Date(), assignedTo: ticket.assignedTo ?? by.userId, ...(ticket.status === 'NEW' && { status: 'OPEN' }) } });
      await this.work.say(db, by, ticket.id, { event: 'AGREEMENT_ASKED', detail: numberText(number), internal: true, wordsEncrypted: sealTicket(this.config.hashSecret, words) });
      await this.work.log(db, by, 'ticket.agreement_ask', ticket.id, { ticket: ticket.number, agreement: numberText(number) });
      return ticket.id;
    });
    this.news.toLeads(ticketId);
  }

  /** Super Admin, for this one agreement and this one ticket; the ticket goes back to who has it. */
  async answer(by: AuthMember, id: string, askId: string, allow: boolean): Promise<void> {
    const ticketId = await this.database.run(withTests(by), async (db) => {
      const ticket = await this.work.hold(db, id);
      const ask = await db.agreementAsk.findFirst({ where: { id: askId, allowed: null, ticket: { OR: [{ id: ticket.id }, { mergedIntoId: ticket.id }] } } });
      if (!ask || ticket.status === 'CLOSED') throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      await db.agreementAsk.update({ where: { id: ask.id }, data: { allowed: allow, decidedAt: new Date() } });
      await db.ticket.update({ where: { id: ticket.id }, data: { escalatedTo: null, escalatedAt: null } });
      await this.work.say(db, by, ticket.id, { event: allow ? 'AGREEMENT_YES' : 'AGREEMENT_NO', detail: numberText(ask.number), internal: true });
      await this.work.log(db, by, allow ? 'ticket.agreement_yes' : 'ticket.agreement_no', ticket.id, { ticket: ticket.number, agreement: numberText(ask.number) });
      return ticket.id;
    });
    this.news.toTeam(ticketId);
  }

  /** The record itself, only to read; the database gives it only after the yes and while the ticket goes on. */
  async open(by: AuthMember, id: string, askId: string): Promise<AgreementForStaff> {
    const { line } = await this.rules.current();
    return this.database.run(actorOf(by), async (db) => {
      const ticket = await this.work.hold(db, id);
      const [found] = await db.$queryRaw<{ record: object | null }[]>`SELECT app_agreement_for_staff(k.id) AS record FROM agreement_asks k JOIN tickets t ON t.id = k.ticket_id WHERE k.id = ${askId}::uuid AND ${ticket.id}::uuid IN (t.id, t.merged_into_id)`;
      if (!found?.record) throw refuse('AGREEMENT_GONE', HttpStatus.NOT_FOUND);
      const row = JSON.parse(JSON.stringify(found.record), (key, value: unknown) => (typeof value === 'string' && DATES.includes(key) ? new Date(value) : value)) as Row & { from: Omit<Side, 'name'>; to: Omit<Side, 'name'> };
      await this.work.log(db, by, 'ticket.agreement_look', ticket.id, { ticket: ticket.number, agreement: numberText(row.number) });
      const { property, ...record } = agreementRecord(row, row.fromId, null, new Date(), line);
      return { ...record, property: 'purpose' in property ? property : null, from: { ...row.from, name: row.fromName }, to: { ...row.to, name: row.toName } };
    });
  }
}
