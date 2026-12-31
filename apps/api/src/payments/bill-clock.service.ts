import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { LiveEvents } from '../live/live-events.js';
import { BillsService } from './bills.service.js';
import { CompanyPayService } from './company-pay.service.js';

const MINUTE = 60_000;

/** What happens to the payments by itself, looked at every minute. Several servers may do it at once: each thing happens once. */
@Injectable()
export class BillClock implements OnModuleDestroy {
  private readonly logger = new Logger('Payments');
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly bills: BillsService,
    private readonly company: CompanyPayService,
    private readonly live: LiveEvents,
  ) {}

  /** Called once the server listens (main.ts). */
  start(): void {
    this.timer = setInterval(() => void this.tick().catch(() => this.logger.warn('the payments could not be looked at')), MINUTE);
    this.timer.unref();
  }
  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async tick(now?: Date): Promise<void> {
    for (const userId of await this.bills.overdue(now)) {
      this.live.tell(userId, 'account');
      this.live.tell(userId, 'payments');
    }
    await this.company.due(now);
  }
}
