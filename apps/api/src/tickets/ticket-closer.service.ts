import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { supportDue } from '@aangan/validation';
import { timeId } from '../common/crypto.js';
import { DatabaseService } from '../database/database.service.js';
import { SupportRulesService } from '../support/support-rules.service.js';
import { TicketNewsService } from './ticket-news.service.js';

const TEN_MINUTES = 600_000;
/** So many at once; the rest next time. */
const AT_ONCE = 200;

/** A solved ticket, or one where the member says nothing for some days (7 from the start), closes by itself (owner, 29/12/2026); one that waits too long goes up to Super Admin, when he wants that (Phase 10.10). Several servers may do it at once: each ticket closes once. */
@Injectable()
export class TicketCloserService implements OnModuleDestroy {
  private readonly logger = new Logger('TicketCloser');
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly news: TicketNewsService,
    private readonly support: SupportRulesService,
  ) {}

  /** Called once the server listens (main.ts). */
  start(): void {
    this.timer = setInterval(() => {
      void this.closeDue().catch(() => this.logger.warn('old tickets could not be closed'));
      void this.sendUpLate().catch(() => this.logger.warn('late tickets could not be sent up'));
    }, TEN_MINUTES);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async closeDue(): Promise<void> {
    const { closeDays } = (await this.support.current()).answer;
    const closed = await this.database.run({ kind: 'system', reason: 'ticket over' }, async (db) => {
      const rows = await db.$queryRaw<{ id: string; userId: string | null }[]>`
        UPDATE tickets SET status = 'CLOSED', closed_at = now(), updated_at = now()
        WHERE id IN (
          SELECT id FROM tickets WHERE status IN ('WAITING', 'SOLVED') AND waits_since <= now() - make_interval(days => ${closeDays}::int) ORDER BY id LIMIT ${AT_ONCE} FOR UPDATE SKIP LOCKED
        )
        RETURNING id, user_id AS "userId"`;
      if (rows.length > 0) await db.ticketMessage.createMany({ data: rows.map(({ id }) => ({ id: timeId(), ticketId: id, side: 'SYSTEM', event: 'CLOSED' })) });
      return rows;
    });
    for (const { userId } of closed) if (userId) this.news.toMember(userId);
  }

  /** Nobody answered, and so many support hours are over since the promised time: Super Admin sees it. Who has the ticket keeps it. */
  async sendUpLate(now = new Date()): Promise<void> {
    const { staff, time } = await this.support.current();
    if (staff.late === 0) return;
    const sent = await this.database.run({ kind: 'system', reason: 'ticket late' }, async (db) => {
      // So many hours of support are never less than so many hours of the clock.
      const rows = await db.$queryRaw<{ id: string; dueAt: Date }[]>`
        SELECT id, due_at AS "dueAt" FROM tickets t
        WHERE status IN ('NEW', 'OPEN') AND answered_at IS NULL AND escalated_to IS NULL AND due_at <= ${now}::timestamptz - make_interval(hours => ${staff.late}::int)
          AND NOT EXISTS (SELECT 1 FROM complaints c WHERE c.ticket_id = t.id AND c.done_at IS NULL)
        ORDER BY due_at LIMIT ${AT_ONCE} FOR UPDATE SKIP LOCKED`;
      const late = rows.filter((r) => supportDue(r.dueAt, staff.late, time) <= now).map((r) => r.id);
      if (late.length === 0) return [];
      await db.ticket.updateMany({ where: { id: { in: late } }, data: { escalatedTo: 'ADMIN', escalatedAt: now } });
      await db.ticketMessage.createMany({ data: late.map((id) => ({ id: timeId(), ticketId: id, side: 'SYSTEM', event: 'SENT_ON', detail: 'ADMIN', internal: true })) });
      return late;
    });
    for (const id of sent) this.news.toLeads(id);
  }
}
