import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { buildCookie, cookieNames } from '../auth/cookies.js';
import { LOOK_MINUTES, LookService } from '../auth/look.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsAanganEmail, IsCity, IsFullName, IsIndianMobile, IsReason, Trim } from '../common/validators.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type ClosedAccount, type DataAsk, DELETION_TABS, type DeletionNumbers, DeletionsService, type DeletionTab, type TakenListing } from './deletions.service.js';
import { MemberControlService, type NewMember } from './member-control.service.js';
import { ReasonBody } from './members.controller.js';
import { MEMBER_ROLES, type MemberRole } from './members.service.js';

class FactsBody {
  @CleanText()
  @IsFullName()
  fullName!: string;

  /** 10 digits after +91. */
  @IsIndianMobile()
  phone!: string;

  @Trim()
  @IsAanganEmail()
  email!: string;

  @CleanText()
  @IsCity()
  city!: string;
}
class NewMemberBody extends FactsBody implements NewMember {
  @IsIn(MEMBER_ROLES)
  role!: MemberRole;

  @IsIn(['demo', 'active'])
  as!: 'demo' | 'active';
}
class EditBody extends FactsBody {
  @CleanText()
  @IsReason()
  reason!: string;
}
class LookBody extends ReasonBody {
  /** The private book of a broker too (V3-10). */
  @IsOptional()
  @IsBoolean()
  private?: boolean;
}
class ClosedQuery extends ListQuery {
  @IsIn(DELETION_TABS)
  tab!: DeletionTab;
}
class NumbersResponse implements DeletionNumbers {
  back!: number;
  over!: number;
  data!: number;
  listings!: number;
}
interface HttpResponse {
  append(name: string, value: string): unknown;
}

/** Super Admin's own hand on an account (P1 Master Control, V3-2; Phase 10.7). Each one asks the authenticator code first. */
@ApiTags('admin')
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class MemberControlController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly control: MemberControlService,
    private readonly deletions: DeletionsService,
    private readonly looks: LookService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Post('members')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  add(@CurrentMember() admin: AuthMember, @Body() body: NewMemberBody): Promise<{ id: string; mailed: boolean }> {
    return this.control.add(admin, body);
  }

  @Post('members/:id/edit')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async edit(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason, ...facts }: EditBody): Promise<void> {
    await this.control.edit(admin, id, facts, reason);
  }

  @Post('members/:id/close')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async close(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.control.close(admin, id, reason);
  }

  @Post('members/:id/open-closed')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async open(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.control.open(admin, id, reason);
  }

  @Post('members/:id/delete')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async forget(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.control.forget(admin, id, reason);
  }

  /** "View as user": from here on this browser shows the member's screens, for 15 minutes, only to look. What a broker keeps private stays shut, unless `private` (V3-10): only where "Broker private data" is on for him. */
  @Post('members/:id/look')
  @HttpCode(HttpStatus.NO_CONTENT)
  async look(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason, private: isPrivate }: LookBody, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const token = await this.looks.open(admin, id, reason, isPrivate === true);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).look, token, LOOK_MINUTES * 60));
  }

  @Get('deletions/numbers')
  @ApiOkResponse({ type: NumbersResponse })
  numbers(@CurrentMember() admin: AuthMember): Promise<DeletionNumbers> {
    return this.deletions.numbers(admin);
  }

  @Get('deletions/accounts')
  accounts(@CurrentMember() admin: AuthMember, @Query() query: ClosedQuery): Promise<ListPage<ClosedAccount>> {
    return this.deletions.accounts(admin, query.tab, query);
  }

  @Get('deletions/data')
  dataAsks(@CurrentMember() admin: AuthMember, @Query() query: ListQuery): Promise<ListPage<DataAsk>> {
    return this.deletions.dataAsks(admin, query);
  }

  @Get('deletions/listings')
  listings(@CurrentMember() admin: AuthMember, @Query() query: ListQuery): Promise<ListPage<TakenListing>> {
    return this.deletions.listings(admin, query);
  }

  @Post('deletions/data/:id/ready')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  dataReady(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ mailed: boolean }> {
    return this.deletions.dataReady(admin, id);
  }
}
