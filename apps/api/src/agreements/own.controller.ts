import { applyDecorators, Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsUUID } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { buildCookie, cookieNames } from '../auth/cookies.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TestPanelService } from '../auth/test-panel.service.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Feature } from '../features/feature.decorator.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import { GiveBody } from './agreements.controller.js';
import { PutBody } from './network.controller.js';
import { OWN_TABS, type OwnDone, type OwnLine, type OwnNumbers, OwnService, type OwnTab } from './own.service.js';

/** So many at a time. */
const Ids = () => applyDecorators(IsArray(), ArrayMinSize(1), ArrayMaxSize(50), ArrayUnique(), IsUUID(undefined, { each: true }));

class OwnQuery extends ListQuery {
  @IsIn(OWN_TABS)
  tab!: OwnTab;
}
class IdsBody {
  @Ids()
  ids!: string[];
}
class PutAllBody extends PutBody {
  @Ids()
  ids!: string[];
}
class GiveAllBody extends GiveBody {
  @Ids()
  ids!: string[];
}
interface HttpResponse {
  append(name: string, value: string): void;
}

/** "Aangan's own properties" (V4 point 9; Phase 10.9): only while Super Admin works as Aangan (`ofAangan`); a broker gets a no. */
@ApiTags('own')
@Controller('own')
@Feature('listings')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BROKER')
export class OwnController {
  constructor(private readonly own: OwnService) {}

  @Get()
  list(@CurrentMember() member: AuthMember, @Query() query: OwnQuery): Promise<ListPage<OwnLine>> {
    return this.own.list(member, query);
  }

  @Get('numbers')
  numbers(@CurrentMember() member: AuthMember): Promise<OwnNumbers> {
    return this.own.numbers(member);
  }

  @Post('publish')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  publish(@CurrentMember() member: AuthMember, @Body() { ids }: IdsBody): Promise<OwnDone> {
    return this.own.publish(member, ids);
  }

  @Post('network')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  network(@CurrentMember() member: AuthMember, @Body() { ids, ...body }: PutAllBody): Promise<OwnDone> {
    return this.own.put(member, ids, body);
  }

  @Post('give')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  give(@CurrentMember() member: AuthMember, @Body() { ids, ...body }: GiveAllBody): Promise<OwnDone> {
    return this.own.give(member, ids, body);
  }

  @Post('unpublish')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  unpublish(@CurrentMember() member: AuthMember, @Body() { ids }: IdsBody): Promise<OwnDone> {
    return this.own.unpublish(member, ids);
  }
}

/** The way in, from Super Admin's own panel. */
@ApiTags('admin')
@Controller('admin/own')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminOwnController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly tests: TestPanelService,
    private readonly own: OwnService,
  ) {}

  @Get()
  async numbers(@CurrentMember() admin: AuthMember): Promise<OwnNumbers> {
    return this.own.numbers(await this.tests.house(admin));
  }

  /** From here on this browser works as Aangan, until "Back to Super Admin" or the end of his own login. */
  @Post('open')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async open(@CurrentMember() admin: AuthMember, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).test, await this.tests.openHouse(admin)));
  }
}
