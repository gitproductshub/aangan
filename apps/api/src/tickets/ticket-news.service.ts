import { Inject, Injectable, Logger } from '@nestjs/common';
import { websiteOrigin } from '../auth/lock-link.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { MessagingService } from '../messaging/messaging.service.js';

const SYSTEM: DbActor = { kind: 'system', reason: 'news of a ticket' };

/** Who hears of a ticket, at once in the app; the member of an answer also by email (Common p4, P7; Phase 9.3). Called after the change is saved. */
@Injectable()
export class TicketNewsService {
  private readonly logger = new Logger('TicketNews');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
    private readonly messaging: MessagingService,
  ) {}

  /** A new one, or a word of the member: whoever has it, or everybody who could take it. */
  toTeam(ticketId: string): void {
    this.tell(ticketId, [{ role: 'SUPER_ADMIN' }, { role: 'STAFF', staffRole: { rights: { has: 'tickets.work' } } }], true);
  }
  /** Sent on: Super Admin and every Team Lead. */
  toLeads(ticketId: string): void {
    this.tell(ticketId, [{ role: 'SUPER_ADMIN' }, { role: 'STAFF', staffRole: { rights: { hasEvery: ['tickets.work', 'tickets.lead'] } } }]);
  }

  private tell(ticketId: string, who: Prisma.UserWhereInput[], ownerOnly = false): void {
    void this.database
      .run(SYSTEM, async (db) => {
        const ticket = await db.ticket.findUnique({ where: { id: ticketId }, select: { assignedTo: true, isTest: true } });
        if (!ticket) return [];
        if (ownerOnly && ticket.assignedTo) return [ticket.assignedTo];
        const team = await db.user.findMany({ where: { status: 'ACTIVE', isTest: ticket.isTest, OR: who }, select: { id: true } });
        return team.map((t) => t.id);
      })
      .then((ids) => ids.forEach((id) => this.live.tell(id, 'tickets')))
      .catch(() => this.logger.warn('the team was not told about a ticket'));
  }

  toMember(userId: string): void {
    this.live.tell(userId, 'tickets');
  }

  /** The answer by email. When it does not go out, the answer still stands in the app. */
  async mail(userId: string, ticket: { id: string; number: number }, words: string | null, solved: boolean): Promise<void> {
    try {
      const to = await this.database.run(SYSTEM, (db) => db.user.findFirst({ where: { id: userId, isTest: false, status: { not: 'CLOSED' } }, select: { email: true } }));
      if (to) await this.messaging.sendTicketAnswer(to.email, { number: ticket.number, words, solved, url: `${websiteOrigin(this.config)}/app/my-tickets/${ticket.id}` });
    } catch (error) {
      this.logger.error(`The email about an answer of support did not go out: ${error instanceof Error ? error.name : 'unknown error'}`);
    }
  }
}
