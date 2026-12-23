import { Injectable } from '@nestjs/common';
import { isDemoDays } from '@aangan/validation';
import { DatabaseService } from '../database/database.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { type SuperAdminChange, SuperAdminSetting } from '../settings/provider-setting.js';

/** Roles that can get a demo (free trial). Customer: no demo (P1 Demo, V4-11 table): always Active. */
export const DEMO_ROLES = ['BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'] as const;
export type DemoRole = (typeof DEMO_ROLES)[number];
/** When the demo of a new member starts: at the registration, or when Super Admin approves (P1 Demo). */
export const DEMO_STARTS = ['REGISTRATION', 'APPROVAL'] as const;
export type DemoStart = (typeof DEMO_STARTS)[number];

export type DemoSetting = {
  /** Demo Mode ON / OFF for the whole platform (P1 Demo). OFF = a new business member waits as Pending. */
  enabled: boolean;
  start: DemoStart;
  /** Demo days of the platform, for every role without days of its own. */
  platformDays: number;
  /** Demo days per role (P1 Demo "Role-wise din"); null = the days of the platform. */
  days: Record<DemoRole, number | null>;
};

/**
 * Starting values until Super Admin changes them. From the PDF example (P1 Demo: "Builder 10, Broker 7, Vendor 7,
 * Customer: demo nahi"); Developer like Builder (projects).
 */
const DEFAULT_DEMO: DemoSetting = {
  enabled: true,
  start: 'REGISTRATION',
  platformDays: 7,
  days: { BROKER: 7, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 },
};

/** `start` and `platformDays` came later (Phase 2.3): a value stored without them keeps working as before. */
function parseDemoSetting(stored: unknown): DemoSetting | null {
  if (!stored || typeof stored !== 'object') return null;
  const s = stored as { enabled?: unknown; start?: unknown; platformDays?: unknown; days?: Record<string, unknown> };
  const start = DEMO_STARTS.find((v) => v === (s.start ?? DEFAULT_DEMO.start));
  const platformDays = s.platformDays ?? DEFAULT_DEMO.platformDays;
  if (typeof s.enabled !== 'boolean' || !start || !isDemoDays(platformDays) || !s.days || typeof s.days !== 'object') return null;
  const days = {} as DemoSetting['days'];
  for (const role of DEMO_ROLES) {
    const d = s.days[role];
    if (d !== null && !isDemoDays(d)) return null;
    days[role] = d as number | null;
  }
  return { enabled: s.enabled, start, platformDays: platformDays as number, days };
}

/**
 * Super Admin > Settings > Demo (P1 Demo): ON / OFF, when it starts, days. Stored in platform_settings, changed only by
 * Super Admin with a fresh 2FA check + change log. A change counts for new members only ("Apply to all" is its own step).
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

  async change(by: SuperAdminChange, next: DemoSetting): Promise<void> {
    await this.setting.change(by, next, await this.current());
  }

  /**
   * Days of demo for a member, or null when the role gets no demo. One member (`own`) wins over the role, the role over the
   * platform (P1 Demo "Priority").
   */
  static daysFor(setting: DemoSetting, role: AccountRole, own: number | null = null): number | null {
    return isDemoRole(role) ? (own ?? setting.days[role] ?? setting.platformDays) : null;
  }
}

export function isDemoRole(role: AccountRole): role is DemoRole {
  return (DEMO_ROLES as readonly string[]).includes(role);
}
