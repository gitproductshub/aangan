import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { DatabaseService, type Db } from '../database/database.service.js';
import { LiveEvents } from '../live/live-events.js';

const MINUTE = 60_000;

/** What happens to the plans by itself, looked at every minute. Several servers may do it at once: each thing happens once. */
@Injectable()
export class PlanClock implements OnModuleDestroy {
  private readonly logger = new Logger('Plans');
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  /** Called once the server listens (main.ts). */
  start(): void {
    this.timer = setInterval(() => void this.tick().catch(() => this.logger.warn('the plans could not be looked at')), MINUTE);
    this.timer.unref();
  }
  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    // A demo or a plan that is over: the panel closes on every open screen at once, also for the team of a company (CLAUDE.md section 20).
    const due = await this.database.run({ kind: 'system', reason: 'demo or plan over' }, async (db) => {
      const ids = (await db.$queryRaw<{ id: string }[]>`SELECT id FROM accounts_due() AS id`).map((r) => r.id);
      return ids.length === 0 ? [] : [...ids, ...(await teamsOf(db, ids))];
    });
    for (const id of due) {
      this.live.tell(id, 'account');
      this.live.tell(id, 'payments');
    }
    // A new month or a higher plan: the enquiries that waited open, the oldest first.
    const opened = await this.database.run({ kind: 'system', reason: 'enquiries that waited' }, (db) => db.$queryRaw<{ id: string }[]>`SELECT id FROM enquiries_open() AS id`);
    for (const { id } of opened) this.live.tell(id, 'enquiries');
  }
}

/** Everybody who works in the companies of these owners. */
async function teamsOf(db: Db, owners: string[]): Promise<string[]> {
  const rows = await db.companyMember.findMany({ where: { leftAt: null, userId: { not: null }, company: { ownerId: { in: owners } } }, select: { userId: true } });
  return rows.flatMap((r) => r.userId ?? []);
}
