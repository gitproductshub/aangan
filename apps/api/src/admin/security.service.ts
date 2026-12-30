import { Injectable } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { DEFAULT_DEVICES, DeviceLimitService, type DeviceLimits } from '../auth/device-limit.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { MEMBER_ROLES, type MemberRole } from './members.service.js';

export interface SecuritySettings {
  /** Two-step login is a must for this role. Super Admin and staff: always, so they are not here. */
  twoFactor: Record<MemberRole, boolean>;
  /** Customer: devices in all. The others: so many phones and so many computers. */
  devices: DeviceLimits;
}
export interface SecurityView extends SecuritySettings {
  /** How Aangan came, for "Reset to default" (owner, 24/12/2026). */
  defaults: SecuritySettings;
}

const perRole = (value: (r: MemberRole) => boolean) => Object.fromEntries(MEMBER_ROLES.map((r) => [r, value(r)])) as Record<MemberRole, boolean>;
/** V5-23: each member decides about two-step login until Super Admin makes it a must. */
const DEFAULTS: SecuritySettings = { twoFactor: perRole(() => false), devices: DEFAULT_DEVICES };

/** Super Admin > Settings > Security (V5-23, Phase 2.4): two-step login and device numbers per role. */
@Injectable()
export class SecurityService {
  constructor(
    private readonly twoFactor: TwoFactorService,
    private readonly deviceLimits: DeviceLimitService,
  ) {}

  async read(): Promise<SecurityView> {
    const [on, devices] = await Promise.all([this.twoFactor.roles(), this.deviceLimits.current()]);
    return { twoFactor: perRole((r) => on[r] === true), devices, defaults: DEFAULTS };
  }

  async changeTwoFactor(admin: AuthMember, next: Record<MemberRole, boolean>, reason: string): Promise<void> {
    await this.twoFactor.changeRoles({ userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason }, next);
  }

  async changeDevices(admin: AuthMember, next: DeviceLimits, reason: string): Promise<void> {
    await this.deviceLimits.change({ userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason }, next);
  }
}
