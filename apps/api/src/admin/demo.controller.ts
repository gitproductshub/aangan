import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { LIMITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { DEMO_ROLES, DEMO_STARTS, type DemoRole, type DemoSetting, type DemoStart } from '../auth/demo-setting.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsDemoDays, IsInviteUses } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import {
  DEMO_CHANGES,
  DEMO_LISTS,
  type DemoApplyPreview,
  type DemoChange,
  type DemoList,
  type DemoOverview,
  type DemoRow,
  DemoService,
  type DemoSummary,
  type InviteRow,
  type NewInvite,
} from './demo.service.js';
import { MemberListResponse, ReasonBody } from './members.controller.js';

/** null = the days of the platform. */
class RoleDaysBody implements Record<DemoRole, number | null> {
  @ValidateIf((b: RoleDaysBody) => b.BROKER !== null)
  @IsDemoDays()
  BROKER!: number | null;

  @ValidateIf((b: RoleDaysBody) => b.BUILDER !== null)
  @IsDemoDays()
  BUILDER!: number | null;

  @ValidateIf((b: RoleDaysBody) => b.DEVELOPER !== null)
  @IsDemoDays()
  DEVELOPER!: number | null;

  @ValidateIf((b: RoleDaysBody) => b.VENDOR !== null)
  @IsDemoDays()
  VENDOR!: number | null;
}

class DemoSettingBody extends ReasonBody implements DemoSetting {
  @IsBoolean()
  enabled!: boolean;

  @IsIn(DEMO_STARTS)
  start!: DemoStart;

  @IsDemoDays()
  platformDays!: number;

  @IsObject()
  @ValidateNested()
  @Type(() => RoleDaysBody)
  days!: RoleDaysBody;
}

class DemoMembersQuery extends ListQuery {
  @IsIn(DEMO_LISTS)
  list!: DemoList;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;

  /** One member alone (a line of the dashboard's to-do list). */
  @IsOptional()
  @IsUUID()
  only?: string;
}

class DemoChangeBody extends ReasonBody {
  @IsIn(DEMO_CHANGES)
  change!: DemoChange;

  /** For give / add / less. */
  @ValidateIf((b: DemoChangeBody) => b.days !== undefined || ['give', 'add', 'less'].includes(b.change))
  @IsDemoDays()
  days?: number;
}

class ApplyBody {
  /** The number of members the preview showed. */
  @IsInt()
  @Min(1)
  expect!: number;
}

class NewInviteBody implements NewInvite {
  @IsIn(DEMO_ROLES)
  role!: DemoRole;

  @IsDemoDays()
  days!: number;

  @IsInviteUses()
  maxUses!: number;

  /** The code works for so many days from now. */
  @IsDemoDays()
  validDays!: number;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.inviteNote)
  note?: string;
}

class DemoOverviewResponse implements DemoOverview {
  setting!: DemoSettingBody;
  defaults!: DemoSettingBody;
  summary!: DemoSummary;
}
class DemoRowResponse extends MemberListResponse implements DemoRow {
  demoEndsAt!: string | null;
  ownDays!: boolean;
}
class DemoRowsResponse implements ListPage<DemoRow> {
  items!: DemoRowResponse[];
  nextCursor!: string | null;
  total!: number;
}
class DemoApplyResponse implements DemoApplyPreview {
  longer!: number;
  shorter!: number;
  same!: number;
  own!: number;
  wouldEnd!: number;
}
class DemoAppliedResponse {
  changed!: number;
}
export class InviteResponse implements InviteRow {
  id!: string;
  code!: string;
  role!: DemoRole;
  days!: number;
  maxUses!: number;
  uses!: number;
  note!: string | null;
  expiresAt!: string;
  createdAt!: string;
  state!: InviteRow['state'];
}
export class InvitesResponse implements ListPage<InviteRow> {
  items!: InviteResponse[];
  nextCursor!: string | null;
  total!: number;
}

/** Super Admin > Settings > Demo (P1 Demo; Phase 2.3). Every change except ending an invite needs a fresh authenticator check. */
@ApiTags('admin')
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  @Get('demo')
  @ApiOkResponse({ type: DemoOverviewResponse })
  overview(@CurrentMember() admin: AuthMember): Promise<DemoOverview> {
    return this.demo.overview(admin);
  }

  @Post('demo/setting')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DemoSettingBody })
  setting(@CurrentMember() admin: AuthMember, @Body() { reason, ...body }: DemoSettingBody): Promise<DemoSetting> {
    // Plain objects: this is what is stored.
    return this.demo.changeSetting(admin, { ...body, days: { ...body.days } }, reason);
  }

  @Get('demo/members')
  @ApiOkResponse({ type: DemoRowsResponse })
  members(@CurrentMember() admin: AuthMember, @Query() query: DemoMembersQuery): Promise<ListPage<DemoRow>> {
    return this.demo.members(admin, query);
  }

  @Post('members/:id/demo')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: DemoChangeBody): Promise<void> {
    await this.demo.changeMember(admin, id, body.change, body.days ?? 0, body.reason);
  }

  @Get('demo/apply')
  @ApiOkResponse({ type: DemoApplyResponse })
  applyPreview(@CurrentMember() admin: AuthMember): Promise<DemoApplyPreview> {
    return this.demo.applyPreview(admin);
  }

  @Post('demo/apply')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DemoAppliedResponse })
  apply(@CurrentMember() admin: AuthMember, @Body() body: ApplyBody): Promise<{ changed: number }> {
    return this.demo.applyToAll(admin, body.expect);
  }

  @Get('demo/invites')
  @ApiOkResponse({ type: InvitesResponse })
  invites(@CurrentMember() admin: AuthMember, @Query() query: ListQuery): Promise<ListPage<InviteRow>> {
    return this.demo.invites(admin, query);
  }

  @Post('demo/invites')
  @Idempotent()
  @HttpCode(HttpStatus.CREATED)
  @ApiOkResponse({ type: InviteResponse })
  newInvite(@CurrentMember() admin: AuthMember, @Body() body: NewInviteBody): Promise<InviteRow> {
    return this.demo.newInvite(admin, body);
  }

  @Post('demo/invites/:id/end')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async endInvite(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.demo.endInvite(admin, id);
  }
}
