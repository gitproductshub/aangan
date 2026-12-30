import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsReason } from '../common/validators.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { clientIp } from '../rate-limit/client-ip.js';
import { type AlertRow, AlertsService } from './alerts.service.js';
import { ApiUseService, USE_DAYS, type UseOne, type UseRow } from './api-use.service.js';
import { LIMIT_NAMES, type LimitName } from './gate.service.js';
import { type BlockedRow, WatchService, type WatchView } from './watch.service.js';

type Asked = Parameters<typeof clientIp>[0];

class WhyBody {
  @CleanText()
  @IsReason()
  reason!: string;
}
class LimitBody extends WhyBody {
  @IsIn(LIMIT_NAMES)
  what!: LimitName;

  @IsInt()
  value!: number;
}
class BlockBody extends WhyBody {
  @IsString()
  @MaxLength(60)
  address!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}
class AlertsQuery extends ListQuery {
  /** Only this one: the message on the phone was tapped. */
  @IsOptional()
  @IsUUID()
  id?: string;
}
class UseQuery {
  @Type(() => Number)
  @IsIn(USE_DAYS)
  days!: number;
}
class BusiestQuery extends UseQuery {
  @IsIn(['member', 'route'])
  by!: 'member' | 'route';
}
class OneQuery extends UseQuery {
  @IsOptional()
  @IsUUID()
  member?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]+ \/[\w/:.*-]{0,190}$/)
  route?: string;
}

/** Super Admin > Aangan control > "Watch" (Phase 10.4): alerts, limits, blocked connections, use of the API. */
@ApiTags('admin')
@Controller('admin/watch')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class WatchController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly watch: WatchService,
    private readonly alerts: AlertsService,
    private readonly use: ApiUseService,
  ) {}

  @Get()
  view(@CurrentMember() admin: AuthMember, @Req() req: Asked): Promise<WatchView> {
    return this.watch.view(admin, clientIp(req, this.config.trustCloudflareIp));
  }

  @Get('alerts')
  list(@CurrentMember() admin: AuthMember, @Query() query: AlertsQuery): Promise<ListPage<AlertRow>> {
    return this.alerts.list(admin, query);
  }

  @Post('alerts/seen')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  allSeen(@CurrentMember() admin: AuthMember): Promise<void> {
    return this.alerts.seen(admin);
  }

  @Post('alerts/:id/seen')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  seen(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.alerts.seen(admin, id);
  }

  @Post('limits')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  limit(@CurrentMember() admin: AuthMember, @Body() { what, value, reason }: LimitBody): Promise<void> {
    return this.watch.changeLimit(admin, what, value, reason);
  }

  @Post('limits/reset')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  reset(@CurrentMember() admin: AuthMember, @Body() { reason }: WhyBody): Promise<void> {
    return this.watch.resetLimits(admin, reason);
  }

  @Get('blocked')
  blocked(@CurrentMember() admin: AuthMember, @Query() query: ListQuery): Promise<ListPage<BlockedRow>> {
    return this.watch.blocked(admin, query);
  }

  @Post('blocked')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  block(@CurrentMember() admin: AuthMember, @Body() { address, days, reason }: BlockBody, @Req() req: Asked): Promise<void> {
    return this.watch.block(admin, address, days, reason, clientIp(req, this.config.trustCloudflareIp));
  }

  @Post('blocked/:id/open')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  open(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: WhyBody): Promise<void> {
    return this.watch.open(admin, id, reason);
  }

  @Get('use')
  busiest(@CurrentMember() admin: AuthMember, @Query() { by, days }: BusiestQuery): Promise<UseRow[]> {
    return this.use.busiest(admin, by, days);
  }

  /** One route, one member, or (neither) the visitors without a login. */
  @Get('use/one')
  one(@CurrentMember() admin: AuthMember, @Query() { member, route, days }: OneQuery): Promise<UseOne> {
    return this.use.one(admin, route ? { route } : { member: member ?? null }, days);
  }
}
