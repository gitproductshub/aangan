import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service.js';

/** A 2FA code must have been checked this recently to switch a provider (V5-25, P1 Master Control). */
const TWO_FACTOR_FRESH_MS = 5 * 60_000;
const CACHE_MS = 15_000;

/** The Super Admin making the change, after a fresh 2FA check (the HTTP route that does the check calls this). */
export interface SuperAdminChange {
  userId: string;
  twoFactorVerifiedAt: Date;
  reason?: string;
}

/**
 * One "which provider is on" switch kept in platform_settings (captcha, email, later payment).
 * Changing it needs Super Admin with a fresh 2FA check and always writes the change log (audit_logs, append-only).
 * Keys never live here: a provider can be chosen only when its keys are in the Environment Variables.
 */
export class ProviderSetting<T extends string> {
  private cached: { value: T | null; at: number } | null = null;

  constructor(
    private readonly database: DatabaseService,
    private readonly key: string,
    private readonly known: readonly T[],
    private readonly names: { action: string; keysMissing: string },
  ) {}

  /** The stored choice, or null when Super Admin never chose (or the stored value is not a known provider). */
  async read(): Promise<T | null> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.value;
    const row = await this.database.run({ kind: 'system', reason: `read ${this.key}` }, (db) =>
      db.platformSetting.findUnique({ where: { key: this.key } }),
    );
    const value = this.known.includes(row?.value as T) ? (row?.value as T) : null;
    this.cached = { value, at: Date.now() };
    return value;
  }

  async change(by: SuperAdminChange, next: T, available: readonly T[], previous: T | null): Promise<void> {
    if (Date.now() - by.twoFactorVerifiedAt.getTime() > TWO_FACTOR_FRESH_MS) {
      throw new ForbiddenException({ code: 'TWO_FACTOR_REQUIRED' });
    }
    if (!available.includes(next)) {
      throw new BadRequestException({ code: this.names.keysMissing, provider: next });
    }
    await this.database.run({ kind: 'member', userId: by.userId, role: 'SUPER_ADMIN' }, async (db) => {
      await db.platformSetting.upsert({
        where: { key: this.key },
        create: { key: this.key, value: next, updatedBy: by.userId },
        update: { value: next, updatedBy: by.userId },
      });
      await db.auditLog.create({
        data: {
          actorUserId: by.userId,
          actorRole: 'SUPER_ADMIN',
          action: this.names.action,
          entityType: 'platform_setting',
          entityId: this.key,
          details: { from: previous, to: next, ...(by.reason ? { reason: by.reason.slice(0, 500) } : {}) },
        },
      });
    });
    this.cached = { value: next, at: Date.now() };
  }
}
