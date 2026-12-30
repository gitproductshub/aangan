import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Res, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsUUID } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { buildCookie, cookieNames } from '../auth/cookies.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { SWITCH_PANEL_ON, type TestAccount, TestPanelService } from '../auth/test-panel.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { AdminListingsService } from '../listings/admin-listings.service.js';
import { TestPropertiesService } from '../listings/test-properties.service.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import { ReasonBody } from './members.controller.js';

class OpenBody {
  @IsUUID()
  id!: string;
}
class SwitchBody extends ReasonBody {
  @IsBoolean()
  on!: boolean;
}
class TestPanelResponse {
  on!: boolean;
  /** How Aangan came, for "Reset to default". */
  defaults!: { on: boolean };
  accounts!: TestAccount[];
}
class PropertiesResponse {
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
    private readonly properties: TestPropertiesService,
  ) {}

  @Get()
  @ApiOkResponse({ type: TestPanelResponse })
  async state(): Promise<TestPanelResponse> {
    return { on: await this.tests.on(), defaults: { on: SWITCH_PANEL_ON }, accounts: await this.tests.accounts() };
  }

  /** From here on this browser is the test account, until "Back to Super Admin" or the end of his own login. */
  @Post('open')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async open(@CurrentMember() admin: AuthMember, @Body() { id }: OpenBody, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    const token = await this.tests.open(admin, id);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).test, token));
  }

  @Post('switch')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { on, reason }: SwitchBody): Promise<void> {
    await this.tests.change(admin, on, reason);
  }

  @Post('empty')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PropertiesResponse })
  async empty(@CurrentMember() admin: AuthMember): Promise<PropertiesResponse> {
    return { properties: await this.listings.emptyTests(admin) };
  }

  /** Ready properties of every kind for the test accounts; only what is not there yet. */
  @Post('fill')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PropertiesResponse })
  async fill(@CurrentMember() admin: AuthMember): Promise<PropertiesResponse> {
    return { properties: await this.properties.fill(admin) };
  }
}
