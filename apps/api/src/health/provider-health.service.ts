import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { CaptchaService } from '../captcha/captcha.service.js';
import type { KeyCheck } from '../common/key-check.js';
import { MessagingService } from '../messaging/messaging.service.js';

/** ok = the provider accepted our key; fail = refused or not reachable; off = Super Admin switched it off. */
export type ProviderState = 'ok' | 'fail' | 'off' | 'pending';

export interface ProviderHealth {
  captcha: ProviderState;
  email: ProviderState;
}

const HOUR = 60 * 60 * 1000;

/**
 * Owner rule (16 Dec): every hour the server checks the active captcha and email provider with our keys (the same
 * check as at start). A failure is an alert for Super Admin: in the log now, a real notification in Part 10.
 */
@Injectable()
export class ProviderHealthService implements OnModuleDestroy {
  private readonly logger = new Logger('ProviderHealth');
  private last: ProviderHealth = { captcha: 'pending', email: 'pending' };
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly captcha: CaptchaService,
    private readonly messaging: MessagingService,
  ) {}

  /** Last result, for GET /health/ready (never asks the providers itself, so the health check stays fast). */
  status(): ProviderHealth {
    return this.last;
  }

  /** Called once the server listens (main.ts): checks now, then every hour. */
  start(): void {
    void this.check();
    this.timer = setInterval(() => void this.check(), HOUR);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async check(): Promise<ProviderHealth> {
    const [captcha, email] = await Promise.all([this.checkCaptcha(), this.checkEmail()]);
    this.last = { captcha, email };
    for (const [name, state] of Object.entries(this.last)) {
      if (state === 'fail') this.logger.error(`SUPER ADMIN ALERT: ${name} provider check failed (key refused or not reachable)`);
    }
    return this.last;
  }

  private async checkCaptcha(): Promise<ProviderState> {
    const id = await this.captcha.provider().catch(() => null);
    if (id === 'off') return 'off';
    const adapter = this.captcha.configuredAdapters().find((a) => a.id === id);
    return adapter ? toState(adapter.checkKeys()) : 'fail';
  }

  private async checkEmail(): Promise<ProviderState> {
    const id = await this.messaging.emailProvider().catch(() => null);
    const adapter = this.messaging.emailAdapters().find((a) => a.id === id);
    return adapter ? toState(adapter.checkKeys()) : 'fail';
  }
}

async function toState(result: Promise<KeyCheck>): Promise<ProviderState> {
  return (await result.catch((): KeyCheck => 'unreachable')) === 'ok' ? 'ok' : 'fail';
}
