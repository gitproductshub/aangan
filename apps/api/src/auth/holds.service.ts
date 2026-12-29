import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { writeAudit } from '../audit/audit.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { type AccountStatus, Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';

export interface OpenedAgain {
  id: string;
  from: AccountStatus;
  to: AccountStatus;
}

/**
 * Suspended / blocked accounts back to the state they had before (demo time is not made longer). One question, however many
 * accounts; one that somebody else is changing right now is left out. The caller writes the audit entries.
 */
export function openAgain(db: Db, which: Prisma.Sql): Promise<OpenedAgain[]> {
  return db.$queryRaw<OpenedAgain[]>`
    WITH held AS (
      SELECT id, status FROM users WHERE status IN ('SUSPENDED', 'BLOCKED') AND ${which} ORDER BY id FOR UPDATE SKIP LOCKED
    )
    UPDATE users u
    SET status = COALESCE(u.status_before_hold, CASE WHEN u.demo_ends_at IS NULL THEN 'ACTIVE' ELSE 'DEMO' END::account_status),
        status_before_hold = NULL,
        suspended_until = NULL,
        review_flags = array_remove(u.review_flags, 'LOCKED_BY_MEMBER'),
        updated_at = now()
    FROM held
    WHERE u.id = held.id
    RETURNING u.id, held.status AS "from", u.status AS "to"`;
}

const MINUTE = 60_000;

/**
 * Suspend for some days (owner, 23 Dec 2026): when the days are over the account opens by itself. Looked at every minute,
 * and also whenever such an account or the Members list is read, so a sleeping server never keeps anyone out. Several
 * servers may do it at the same time: each account is opened, and written down, once.
 */
@Injectable()
export class HoldsService implements OnModuleDestroy {
  private readonly logger = new Logger('Holds');
  private timer: NodeJS.Timeout | undefined;
  private opening: Promise<void> | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  /** Called once the server listens (main.ts). */
  start(): void {
    this.timer = setInterval(() => void this.openDue().catch(() => this.logger.warn('suspended accounts could not be looked at')), MINUTE);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** Several that ask at the same moment share one look. */
  openDue(): Promise<void> {
    this.opening ??= this.open().finally(() => (this.opening = undefined));
    return this.opening;
  }

  private async open(): Promise<void> {
    const opened = await this.database.run({ kind: 'system', reason: 'suspension over' }, async (db) => {
      const rows = await openAgain(db, Prisma.sql`status = 'SUSPENDED' AND suspended_until <= now()`);
      if (rows.length > 0) {
        await writeAudit(db, rows.map(({ id, from, to }) => ({ actorUserId: null, actorRole: null, action: 'member.hold_over', entityType: 'user', entityId: id, details: { from, to } })));
      }
      return rows;
    });
    for (const { id } of opened) this.live.tell(id, 'session');
  }
}
