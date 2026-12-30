import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { CleanText, IsReason } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { LiveEvents } from '../live/live-events.js';
import { EMERGENCIES, type EmergencyName, GateService, type Stopped } from './gate.service.js';

class WhyBody {
  @CleanText()
  @IsReason()
  reason!: string;
}
class StopBody extends WhyBody {
  @IsIn(EMERGENCIES)
  what!: EmergencyName;

  /** true = stopped from now on; false = as always again. */
  @IsBoolean()
  stop!: boolean;
}

/** Super Admin > Aangan control > "Emergency" (P1 Master Control "Emergency switch"; Phase 10.6). None of them can shut Super Admin himself out. */
@ApiTags('admin')
@Controller('admin/emergency')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class EmergencyController {
  constructor(
    private readonly gate: GateService,
    private readonly twoFactor: TwoFactorService,
    private readonly live: LiveEvents,
  ) {}

  @Get()
  now(): { stopped: Stopped } {
    return { stopped: this.gate.stopped() };
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  change(@CurrentMember() admin: AuthMember, @Body() { what, stop, reason }: StopBody): Promise<void> {
    const { [what]: since, ...others } = this.gate.stopped();
    return this.to(admin, stop ? { ...others, [what]: since ?? new Date().toISOString() } : others, reason);
  }

  @Post('reset')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  reset(@CurrentMember() admin: AuthMember, @Body() { reason }: WhyBody): Promise<void> {
    return this.to(admin, {}, reason);
  }

  private async to(admin: AuthMember, next: Stopped, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const now = this.gate.stopped();
    if (EMERGENCIES.every((name) => name in now === name in next)) return;
    await this.gate.stop(by, next);
    // Every open screen asks who it is again, and is told or closed at once.
    this.live.tellAll('notices');
  }
}
