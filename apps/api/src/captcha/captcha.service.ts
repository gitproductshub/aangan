import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import {
  CAPTCHA_ADAPTERS,
  type CaptchaAdapter,
  type CaptchaProviderId,
  CaptchaUnavailableError,
  CAPTCHA_PROVIDERS,
} from './captcha.types.js';

const SETTING_KEY = 'security.captcha_provider';
const DEFAULT_PROVIDER: CaptchaProviderId = 'turnstile';
const CACHE_MS = 15_000;
/** A 2FA code must have been checked this recently to change the provider (V5-25, P1 Master Control). */
const TWO_FACTOR_FRESH_MS = 5 * 60_000;

export interface CaptchaPublicConfig {
  provider: CaptchaProviderId;
  /** Public key for the browser widget; null when the provider is off. */
  siteKey: string | null;
}

/** The Super Admin making the change, after a fresh 2FA check (the HTTP route that does the check calls this). */
export interface SuperAdminChange {
  userId: string;
  twoFactorVerifiedAt: Date;
  reason?: string;
}

/**
 * The one Captcha Service (V5-25). The rest of the app only calls verify(); which provider runs is chosen by
 * Super Admin (Master Control > Security > Captcha provider) and stored in platform_settings.
 */
@Injectable()
export class CaptchaService {
  private cached: { provider: CaptchaProviderId; at: number } | null = null;

  constructor(
    private readonly database: DatabaseService,
    @Inject(CAPTCHA_ADAPTERS) private readonly adapters: CaptchaAdapter[],
  ) {}

  /** Providers Super Admin can pick now: "off" always, the others only when their keys are in the env. */
  available(): CaptchaProviderId[] {
    return CAPTCHA_PROVIDERS.filter((p) => p === 'off' || this.adapters.some((a) => a.id === p));
  }

  async provider(): Promise<CaptchaProviderId> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.provider;
    const row = await this.database.run({ kind: 'system', reason: 'read captcha provider' }, (db) =>
      db.platformSetting.findUnique({ where: { key: SETTING_KEY } }),
    );
    const value = row?.value;
    const provider = CAPTCHA_PROVIDERS.includes(value as CaptchaProviderId) ? (value as CaptchaProviderId) : DEFAULT_PROVIDER;
    this.cached = { provider, at: Date.now() };
    return provider;
  }

  async publicConfig(): Promise<CaptchaPublicConfig> {
    const provider = await this.provider();
    if (provider === 'off') return { provider, siteKey: null };
    return { provider, siteKey: this.adapter(provider).siteKey };
  }

  /** true = request may go on. Fails closed: a provider without keys, or not reachable, throws CaptchaUnavailableError. */
  async verify(token: string | undefined, ip: string | undefined): Promise<boolean> {
    const provider = await this.provider();
    if (provider === 'off') return true;
    const adapter = this.adapter(provider);
    if (!token || token.length > 4096) return false;
    return adapter.verify(token, ip);
  }

  /** Super Admin switch with 2FA confirm and change log (audit_logs, append-only). */
  async changeProvider(by: SuperAdminChange, next: CaptchaProviderId): Promise<void> {
    if (Date.now() - by.twoFactorVerifiedAt.getTime() > TWO_FACTOR_FRESH_MS) {
      throw new ForbiddenException({ code: 'TWO_FACTOR_REQUIRED' });
    }
    if (!this.available().includes(next)) {
      throw new BadRequestException({ code: 'CAPTCHA_KEYS_MISSING', provider: next });
    }
    const previous = await this.provider();
    await this.database.run({ kind: 'member', userId: by.userId, role: 'SUPER_ADMIN' }, async (db) => {
      await db.platformSetting.upsert({
        where: { key: SETTING_KEY },
        create: { key: SETTING_KEY, value: next, updatedBy: by.userId },
        update: { value: next, updatedBy: by.userId },
      });
      await db.auditLog.create({
        data: {
          actorUserId: by.userId,
          actorRole: 'SUPER_ADMIN',
          action: 'security.captcha_provider.change',
          entityType: 'platform_setting',
          entityId: SETTING_KEY,
          details: { from: previous, to: next, ...(by.reason ? { reason: by.reason.slice(0, 500) } : {}) },
        },
      });
    });
    this.cached = { provider: next, at: Date.now() };
  }

  private adapter(provider: Exclude<CaptchaProviderId, 'off'>): CaptchaAdapter {
    const adapter = this.adapters.find((a) => a.id === provider);
    if (!adapter) throw new CaptchaUnavailableError(`${provider} keys are not set`);
    return adapter;
  }
}
