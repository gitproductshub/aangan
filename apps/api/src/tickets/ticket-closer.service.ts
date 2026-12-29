import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { SUPPORT } from '@aangan/validation';
import { timeId } from '../common/crypto.js';
import { DatabaseService } from '../database/database.service.js';
import { TicketNewsService } from './ticket-news.service.js';

const TEN_MINUTES = 600_000;
/** So many at once; the rest next time. */
const AT_ONCE = 200;

/** A solved ticket, or one where the member says nothing for 7 days, closes by itself (owner, 29/12/2026). Several servers may do it at once: each ticket closes once. */
@Injectable()
export class TicketCloserService implements OnModuleDestroy {
  private readonly logger = new Logger('TicketCloser');
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly news: TicketNewsService,
  ) {}

  /** Called once the server listens (main.ts). */
  start(): void {
    this.timer = setInterval(() => void this.closeDue().catch(() => this.logger.warn('old tickets could not be closed')), TEN_MINUTES);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async closeDue(): Promise<void> {
    const closed = await this.database.run({ kind: 'system', reason: 'ticket over' }, async (db) => {
      const rows = await db.$queryRaw<{ id: string; userId: string | null }[]>`
        UPDATE tickets SET status = 'CLOSED', closed_at = now(), updated_at = now()
        WHERE id IN (
          SELECT id FROM tickets WHERE status IN ('WAITING', 'SOLVED') AND waits_since <= now() - make_interval(days => ${SUPPORT.closeDays}::int) ORDER BY id LIMIT ${AT_ONCE} FOR UPDATE SKIP LOCKED
        )
        RETURNING id, user_id AS "userId"`;
      if (rows.length > 0) await db.ticketMessage.createMany({ data: rows.map(({ id }) => ({ id: timeId(), ticketId: id, side: 'SYSTEM', event: 'CLOSED' })) });
      return rows;
    });
    for (const { userId } of closed) if (userId) this.news.toMember(userId);
  }
}
