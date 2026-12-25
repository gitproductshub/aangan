import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Res, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { buildCookie, cookieNames } from '../auth/cookies.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { SWITCH_PANEL_ON, TEST_ROLES, TestPanelService, type TestRole } from '../auth/test-panel.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { AdminListingsService } from '../listings/admin-listings.service.js';
import { RateLimit } from '../rate-limit/rate-limit.js';

class OpenBody {
  @IsIn(TEST_ROLES)
  role!: TestRole;
}
class SwitchBody {
  @IsBoolean()
  on!: boolean;
}
class TestPanelResponse {
  on!: boolean;
  /** How Aangan came, for "Reset to default". */
  defaults!: { on: boolean };
}
class EmptiedResponse {
  properties!: number;
}

interface HttpResponse {
  append(name: string, value: string): void;
}

/** "Switch panel" (owner, 25/12/2026; Phase 2.9): only Super Admin, never staff; every action after a fresh authenticator check. */
@ApiTags('admin')
@Controller('admin/test-panel')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class TestPanelController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly tests: TestPanelService,
    private readonly listings: AdminListingsService,
  ) {}

  @Get()
  @ApiOkResponse({ type: TestPanelResponse })
  async state(): Promise<TestPanelResponse> {
    return { on: await this.tests.on(), defaults: { on: SWITCH_PANEL_ON } };
  }

  /** From here on this browser is the test account of that role, until "Back to Super Admin" or the end of his own login. */
  @Post('open')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async open(@CurrentMember() admin: AuthMember, @Body() { role }: OpenBody, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    const token = await this.tests.open(admin, role);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).test, token));
  }

  @Post('switch')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { on }: SwitchBody): Promise<void> {
    await this.tests.change(admin, on);
  }

  @Post('empty')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: EmptiedResponse })
  async empty(@CurrentMember() admin: AuthMember): Promise<EmptiedResponse> {
    return { properties: await this.listings.emptyTests(admin) };
  }
}
