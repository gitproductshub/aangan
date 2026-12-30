import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { OtpError } from '../otp/otp.errors.js';
import { ProviderSetting, type SuperAdminChange } from '../settings/provider-setting.js';
import {
  CAPTCHA_ADAPTERS,
  type CaptchaAdapter,
  type CaptchaCheck,
  type CaptchaProviderId,
  CaptchaUnavailableError,
  CAPTCHA_PROVIDERS,
} from './captcha.types.js';

export const DEFAULT_CAPTCHA: CaptchaProviderId = 'turnstile';

export interface CaptchaPublicConfig {
  provider: CaptchaProviderId;
  /** Public key for the browser widget; null when the provider is off. */
  siteKey: string | null;
}

/**
 * The one Captcha Service (V5-25). The rest of the app only calls verify(); which provider runs is chosen by
 * Super Admin (Master Control > Security > Captcha provider) and stored in platform_settings.
 */
@Injectable()
export class CaptchaService {
  private readonly logger = new Logger(CaptchaService.name);
  private readonly setting: ProviderSetting<CaptchaProviderId>;

  constructor(
    database: DatabaseService,
    @Inject(CAPTCHA_ADAPTERS) private readonly adapters: CaptchaAdapter[],
  ) {
    this.setting = new ProviderSetting(database, 'security.captcha_provider', CAPTCHA_PROVIDERS, {
      action: 'security.captcha_provider.change',
      keysMissing: 'CAPTCHA_KEYS_MISSING',
    });
  }

  /** Providers Super Admin can pick now: "off" always, the others only when their keys are in the env. */
  available(): CaptchaProviderId[] {
    return CAPTCHA_PROVIDERS.filter((p) => p === 'off' || this.adapters.some((a) => a.id === p));
  }

  async provider(): Promise<CaptchaProviderId> {
    return (await this.setting.read()) ?? DEFAULT_CAPTCHA;
  }

  async publicConfig(): Promise<CaptchaPublicConfig> {
    const provider = await this.provider();
    if (provider === 'off') return { provider, siteKey: null };
    return { provider, siteKey: this.adapter(provider).siteKey };
  }

  /** true = request may go on. Fails closed: a provider without keys, or not reachable, throws CaptchaUnavailableError. */
  async verify(token: string | undefined): Promise<CaptchaCheck> {
    const provider = await this.provider();
    if (provider === 'off') return { human: true, reasons: [] };
    const adapter = this.adapter(provider);
    if (!token || token.length > 4096) return { human: false, reasons: ['missing-input-response'] };
    const check = await adapter.verify(token);
    // The provider's reason (never the token) helps find why a solved check was refused.
    if (!check.human) this.logger.warn(`${provider} refused a token: ${check.reasons.join(', ') || 'no reason given'}`);
    return check;
  }

  /** For a form: goes on for a person, else refuses with the words the website knows. */
  async human(token: string | undefined): Promise<void> {
    let check: CaptchaCheck;
    try {
      check = await this.verify(token);
    } catch (e) {
      if (e instanceof CaptchaUnavailableError) throw new OtpError('SERVICE_UNAVAILABLE', HttpStatus.SERVICE_UNAVAILABLE);
      throw e;
    }
    if (!check.human) throw new OtpError('CAPTCHA_FAILED', HttpStatus.BAD_REQUEST);
  }

  /** Every configured captcha adapter, for the startup key check. */
  configuredAdapters(): readonly CaptchaAdapter[] {
    return this.adapters;
  }

  /** Super Admin switch with 2FA confirm and change log (audit_logs, append-only). */
  async changeProvider(by: SuperAdminChange, next: CaptchaProviderId): Promise<void> {
    await this.setting.change(by, next, this.available(), await this.provider());
  }

  private adapter(provider: Exclude<CaptchaProviderId, 'off'>): CaptchaAdapter {
    const adapter = this.adapters.find((a) => a.id === provider);
    if (!adapter) throw new CaptchaUnavailableError(`${provider} keys are not set`);
    return adapter;
  }
}
