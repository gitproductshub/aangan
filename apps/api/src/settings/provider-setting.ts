import { type AuditAction, writeAudit } from '../audit/audit.js';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { DatabaseService } from '../database/database.service.js';

/** A 2FA code must have been checked this recently to change a Master Control setting (V5-25, P1 Master Control). */
export const TWO_FACTOR_FRESH_MS = 5 * 60_000;
const CACHE_MS = 15_000;
/** Every setting of this database that was made, by its key: for going back and for the settings file (Phase 10.6). */
const BOOK = new WeakMap<DatabaseService, Map<string, SuperAdminSetting<Prisma.InputJsonValue>>>();
export const settingNamed = (database: DatabaseService, key: string) => BOOK.get(database)?.get(key);

/** The Super Admin making the change, after a fresh 2FA check (the HTTP route that does the check calls this). */
export interface SuperAdminChange {
  userId: string;
  twoFactorVerifiedAt: Date;
  reason?: string;
}

/**
 * One Master Control setting kept in platform_settings (captcha provider, email provider, login session, later
 * payment). Changing it needs Super Admin with a fresh 2FA check and always writes the change log (audit_logs,
 * append-only). Keys / passwords never live here, only in the Environment Variables.
 */
export class SuperAdminSetting<T extends Prisma.InputJsonValue> {
  private cached: { value: T | null; at: number } | null = null;

  constructor(
    private readonly database: DatabaseService,
    private readonly key: string,
    /** Turns the stored JSON into a valid value, or null when it is missing / not valid. */
    readonly parse: (stored: unknown) => T | null,
    readonly action: AuditAction,
  ) {
    const book = BOOK.get(database) ?? new Map();
    BOOK.set(database, book.set(key, this));
  }

  /** The stored choice, or null when Super Admin never chose (or the stored value is not valid). */
  async read(): Promise<T | null> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.value;
    const row = await this.database.run({ kind: 'system', reason: `read ${this.key}` }, (db) =>
      db.platformSetting.findUnique({ where: { key: this.key } }),
    );
    const value = row ? this.parse(row.value) : null;
    this.cached = { value, at: Date.now() };
    return value;
  }

  async change(by: SuperAdminChange, next: T, previous: T | null): Promise<void> {
    if (Date.now() - by.twoFactorVerifiedAt.getTime() > TWO_FACTOR_FRESH_MS) {
      throw new ForbiddenException({ code: 'TWO_FACTOR_REQUIRED' });
    }
    await this.database.run({ kind: 'member', userId: by.userId, role: 'SUPER_ADMIN' }, async (db) => {
      await db.platformSetting.upsert({
        where: { key: this.key },
        create: { key: this.key, value: next, updatedBy: by.userId },
        update: { value: next, updatedBy: by.userId },
      });
      await writeAudit(db, {
        actorUserId: by.userId,
        actorRole: 'SUPER_ADMIN',
        action: this.action,
        entityType: 'platform_setting',
        entityId: this.key,
        details: { from: previous, to: next, ...(by.reason ? { reason: by.reason.slice(0, 500) } : {}) },
      });
    });
    this.cached = { value: next, at: Date.now() };
  }
}

/**
 * "Which provider is on" switch (captcha, email, later payment): a provider can be chosen only when its keys are
 * in the Environment Variables.
 */
export class ProviderSetting<T extends string> {
  private readonly setting: SuperAdminSetting<T>;

  constructor(
    database: DatabaseService,
    key: string,
    known: readonly T[],
    private readonly names: { action: AuditAction; keysMissing: string },
  ) {
    this.setting = new SuperAdminSetting<T>(
      database,
      key,
      (stored) => (known.includes(stored as T) ? (stored as T) : null),
      names.action,
    );
  }

  read(): Promise<T | null> {
    return this.setting.read();
  }

  async change(by: SuperAdminChange, next: T, available: readonly T[], previous: T | null): Promise<void> {
    if (Date.now() - by.twoFactorVerifiedAt.getTime() > TWO_FACTOR_FRESH_MS) {
      throw new ForbiddenException({ code: 'TWO_FACTOR_REQUIRED' });
    }
    if (!available.includes(next)) {
      throw new BadRequestException({ code: this.names.keysMissing, provider: next });
    }
    await this.setting.change(by, next, previous);
  }
}
