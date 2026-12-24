import { Injectable } from '@nestjs/common';
import { isDeviceLimit } from '@aangan/validation';
import { DatabaseService } from '../database/database.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { type SuperAdminChange, SuperAdminSetting } from '../settings/provider-setting.js';

const LIMIT_ROLES = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'] as const;
/** Customer = devices in all; business roles = so many phones and so many computers. */
export type DeviceLimits = Record<(typeof LIMIT_ROLES)[number], number>;

/** V5-23: customer 2 devices; business roles 1 phone + 1 computer. */
export const DEFAULT_DEVICES: DeviceLimits = { CUSTOMER: 2, BROKER: 1, BUILDER: 1, DEVELOPER: 1, VENDOR: 1 };

function parseLimits(stored: unknown): DeviceLimits | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const given = stored as Record<string, unknown>;
  return Object.fromEntries(LIMIT_ROLES.map((r) => [r, isDeviceLimit(given[r]) ? given[r] : DEFAULT_DEVICES[r]])) as DeviceLimits;
}

/**
 * Super Admin > Settings > Security > "Devices" (V5-23, Phase 2.4): how many devices a member of a role can use at the same
 * time. A new number works from the next login; nobody is logged out by the change itself. Super Admin and staff stay at
 * 1 phone + 1 computer.
 */
@Injectable()
export class DeviceLimitService {
  private readonly setting: SuperAdminSetting<DeviceLimits>;

  constructor(database: DatabaseService) {
    this.setting = new SuperAdminSetting(database, 'security.device_limits', parseLimits, 'security.device_limits.change');
  }

  async current(): Promise<DeviceLimits> {
    return (await this.setting.read()) ?? DEFAULT_DEVICES;
  }

  async of(role: AccountRole): Promise<number> {
    return role === 'SUPER_ADMIN' || role === 'STAFF' ? 1 : (await this.current())[role];
  }

  async change(by: SuperAdminChange, next: DeviceLimits): Promise<void> {
    await this.setting.change(by, next, await this.current());
  }
}
