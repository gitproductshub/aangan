import { Injectable } from '@nestjs/common';
import { HOME_NEWEST } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { DatabaseService } from '../database/database.service.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';

/** Two rows of three on a computer, as in the locked design. */
export const NEWEST = 6;
const asCount = (stored: unknown): number | null => (HOME_NEWEST.some((n) => n === stored) ? (stored as number) : null);

/** Aangan control > Website: what stands on the start page (P1 "Home page ... content control"; Phase 10.11). */
@Injectable()
export class SiteHomeService {
  private readonly setting: SuperAdminSetting<number>;

  constructor(
    database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
  ) {
    this.setting = new SuperAdminSetting<number>(database, 'site.home', asCount, 'site.home.change');
  }

  /** So many of the newest properties; 0 = none stand there. */
  async newest(): Promise<number> {
    return (await this.setting.read()) ?? NEWEST;
  }

  async change(admin: AuthMember, next: number, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const now = await this.newest();
    if (next !== now) await this.setting.change(by, next, now);
  }
}
