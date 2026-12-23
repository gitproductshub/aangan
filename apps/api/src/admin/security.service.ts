import { Injectable } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { DeviceLimitService, type DeviceLimits } from '../auth/device-limit.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { MEMBER_ROLES, type MemberRole } from './members.service.js';

export interface SecuritySettings {
  /** Two-step login is a must for this role. Super Admin and staff: always, so they are not here. */
  twoFactor: Record<MemberRole, boolean>;
  /** Customer: devices in all. The others: so many phones and so many computers. */
  devices: DeviceLimits;
}

/** Super Admin > Settings > Security (V5-23, Phase 2.4): two-step login and device numbers per role. */
@Injectable()
export class SecurityService {
  constructor(
    private readonly twoFactor: TwoFactorService,
    private readonly deviceLimits: DeviceLimitService,
  ) {}

  async read(): Promise<SecuritySettings> {
    const [on, devices] = await Promise.all([this.twoFactor.roles(), this.deviceLimits.current()]);
    return { twoFactor: Object.fromEntries(MEMBER_ROLES.map((r) => [r, on[r] === true])) as Record<MemberRole, boolean>, devices };
  }

  async changeTwoFactor(admin: AuthMember, next: Record<MemberRole, boolean>): Promise<void> {
    await this.twoFactor.changeRoles({ userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin) }, next);
  }

  async changeDevices(admin: AuthMember, next: DeviceLimits): Promise<void> {
    await this.deviceLimits.change({ userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin) }, next);
  }
}
