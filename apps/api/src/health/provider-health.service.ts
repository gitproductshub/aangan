import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { alertSuperAdmin } from '../monitoring/alerts.js';
import { GOOGLE_OAUTH } from '../auth/auth.controller.js';
import type { GoogleOAuth } from '../auth/google-oauth.js';
import { CaptchaService } from '../captcha/captcha.service.js';
import type { KeyCheck } from '../common/key-check.js';
import { MapService } from '../map/map.service.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';
import { TranslationService } from '../translation/translation.service.js';

/** ok = the provider accepted our key; fail = refused or not reachable; off = Super Admin switched it off. */
export type ProviderState = 'ok' | 'fail' | 'off' | 'pending';

export interface ProviderHealth {
  captcha: ProviderState;
  email: ProviderState;
  /** Google login keys (Phase 1.6). */
  google: ProviderState;
  /** Translation of the Terms / Privacy; off = no key set. */
  translation: ProviderState;
  /** Photos, videos, PDFs; off = no keys set. */
  storage: ProviderState;
  /** The map company with a key; off = none, only the free map. */
  map: ProviderState;
}

const HOUR = 60 * 60 * 1000;
/** After a failed check: one lost request must not stand as "fail" for an hour (Google, 24/12/2026). */
const AGAIN = 5 * 60 * 1000;

/**
 * Owner rule (16 Dec): every hour the server checks the active captcha and email provider (and Google login) with our keys (the same
 * check as at start). A failure is an alert for Super Admin.
 */
@Injectable()
export class ProviderHealthService implements OnModuleDestroy {
  private readonly logger = new Logger('ProviderHealth');
  private last: ProviderHealth = { captcha: 'pending', email: 'pending', google: 'pending', translation: 'pending', storage: 'pending', map: 'pending' };
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(
    private readonly captcha: CaptchaService,
    private readonly messaging: MessagingService,
    @Inject(GOOGLE_OAUTH) private readonly google: GoogleOAuth | null,
    private readonly translation: TranslationService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly maps: MapService,
  ) {}

  /** Last result, for GET /health/ready (never asks the providers itself, so the health check stays fast). */
  status(): ProviderHealth {
    return this.last;
  }

  /** Called once the server listens (main.ts): checks now, then every hour; 5 minutes after a failure. */
  start(): void {
    void this.round();
  }

  private async round(): Promise<void> {
    const failed = await this.check().then((h) => Object.values(h).includes('fail'), () => true);
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.round(), failed ? AGAIN : HOUR);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  async check(): Promise<ProviderHealth> {
    const [captcha, email, google, translation, storage, map] = await Promise.all([
      this.checkCaptcha(),
      this.checkEmail(),
      this.google ? toState(this.google.checkKeys()) : Promise.resolve<ProviderState>('off'),
      this.checkTranslation(),
      this.storage ? toState(this.storage.checkKeys()) : Promise.resolve<ProviderState>('off'),
      this.checkMap(),
    ]);
    this.last = { captcha, email, google, translation, storage, map };
    for (const [name, state] of Object.entries(this.last)) {
      if (state === 'fail') alertSuperAdmin(this.logger, `${name} provider check failed (key refused or not reachable)`, { kind: 'COMPANY', company: name });
    }
    return this.last;
  }

  private async checkCaptcha(): Promise<ProviderState> {
    const id = await this.captcha.provider().catch(() => null);
    if (id === 'off') return 'off';
    const adapter = this.captcha.configuredAdapters().find((a) => a.id === id);
    return adapter ? toState(adapter.checkKeys()) : 'fail';
  }

  private async checkTranslation(): Promise<ProviderState> {
    const adapter = await this.translation.active().catch(() => null);
    return adapter ? toState(adapter.checkKeys()) : 'off';
  }

  private async checkMap(): Promise<ProviderState> {
    const adapter = await this.maps.toCheck().catch(() => null);
    return adapter ? toState(adapter.checkKeys()) : 'off';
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
