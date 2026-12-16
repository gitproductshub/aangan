import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';

/** Roles that can get a demo (free trial). Customer: no demo (P1 Demo, V4-11 table): always Active. */
type DemoRole = 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR';
const DEMO_ROLES: readonly DemoRole[] = ['BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'];

type DemoSetting = {
  /** Demo Mode ON / OFF for the whole platform (P1 Demo). OFF = a new business member waits as Pending. */
  enabled: boolean;
  /** Demo days per role (P1 Demo "Role-wise din"). */
  days: Record<DemoRole, number>;
};

/**
 * Starting values until Super Admin changes them (Super Admin > Demo, Part 2). From the PDF example (P1 Demo:
 * "Builder 10, Broker 7, Vendor 7, Customer: demo nahi"); Developer like Builder (projects).
 */
const DEFAULT_DEMO: DemoSetting = { enabled: true, days: { BROKER: 7, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 } };

function parseDemoSetting(stored: unknown): DemoSetting | null {
  if (!stored || typeof stored !== 'object') return null;
  const s = stored as { enabled?: unknown; days?: Record<string, unknown> };
  if (typeof s.enabled !== 'boolean' || !s.days || typeof s.days !== 'object') return null;
  const days = {} as Record<DemoRole, number>;
  for (const role of DEMO_ROLES) {
    const d = s.days[role];
    if (typeof d !== 'number' || !Number.isInteger(d) || d < 1 || d > 365) return null;
    days[role] = d;
  }
  return { enabled: s.enabled, days };
}

/**
 * Super Admin > Demo control (P1 Demo): ON / OFF and days per role. Stored in platform_settings, changed only by
 * Super Admin with a fresh 2FA check + change log (the screen comes with Super Admin, Part 2).
 */
@Injectable()
export class DemoSettingService {
  private readonly setting: SuperAdminSetting<DemoSetting>;

  constructor(database: DatabaseService) {
    this.setting = new SuperAdminSetting(database, 'demo.config', parseDemoSetting, 'demo.config.change');
  }

  async current(): Promise<DemoSetting> {
    return (await this.setting.read()) ?? DEFAULT_DEMO;
  }

  /** Days of demo for a new member of this role, or null when the role gets no demo. */
  static daysFor(setting: DemoSetting, role: AccountRole): number | null {
    return (DEMO_ROLES as readonly string[]).includes(role) ? setting.days[role as DemoRole] : null;
  }
}
