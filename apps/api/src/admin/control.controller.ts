import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { LIMITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import type { DeviceLimits } from '../auth/device-limit.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsAanganEmail, IsDeviceLimit, IsFullName, Trim } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { AUDIT_GROUPS, type AuditFact, type AuditGroup } from './audit-facts.js';
import { AuditLogService, type AuditPerson, type AuditRow } from './audit-log.service.js';
import { ReasonBody } from './members.controller.js';
import type { MemberRole } from './members.service.js';
import { SecurityService, type SecuritySettings, type SecurityView } from './security.service.js';
import { type TeamRow, TeamService } from './team.service.js';

class TwoFactorRolesBody extends ReasonBody implements Record<MemberRole, boolean> {
  @IsBoolean()
  CUSTOMER!: boolean;

  @IsBoolean()
  BROKER!: boolean;

  @IsBoolean()
  BUILDER!: boolean;

  @IsBoolean()
  DEVELOPER!: boolean;

  @IsBoolean()
  VENDOR!: boolean;
}

class DeviceLimitsBody extends ReasonBody implements DeviceLimits {
  @IsDeviceLimit()
  CUSTOMER!: number;

  @IsDeviceLimit()
  BROKER!: number;

  @IsDeviceLimit()
  BUILDER!: number;

  @IsDeviceLimit()
  DEVELOPER!: number;

  @IsDeviceLimit()
  VENDOR!: number;
}

class AuditQuery extends ListQuery {
  @IsOptional()
  @IsIn(AUDIT_GROUPS)
  group?: AuditGroup;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}

export class NewSuperAdminBody {
  @CleanText()
  @IsFullName()
  fullName!: string;

  @Trim()
  @IsAanganEmail()
  email!: string;
}

class SecuritySettingsResponse implements SecuritySettings {
  twoFactor!: TwoFactorRolesBody;
  devices!: DeviceLimitsBody;
}
class SecurityResponse extends SecuritySettingsResponse implements SecurityView {
  defaults!: SecuritySettingsResponse;
}
class AuditPersonResponse implements AuditPerson {
  id!: string;
  fullName!: string;
  role!: AuditPerson['role'];
}
class AuditFactResponse implements AuditFact {
  what!: AuditFact['what'];
  role!: string | null;
  from!: string | null;
  to!: string | null;
}
class AuditRowResponse implements AuditRow {
  id!: string;
  at!: string;
  action!: string;
  by!: AuditPersonResponse | null;
  on!: AuditPersonResponse | null;
  reason!: string | null;
  facts!: AuditFactResponse[];
}
class AuditPageResponse implements ListPage<AuditRow> {
  items!: AuditRowResponse[];
  nextCursor!: string | null;
  total!: number;
}
export class TeamRowResponse implements TeamRow {
  id!: string;
  fullName!: string;
  email!: string;
  open!: boolean;
  twoFactorOn!: boolean;
  lastSeenAt!: string | null;
  createdAt!: string;
  me!: boolean;
  roleId!: string | null;
}
export class TeamPageResponse implements ListPage<TeamRow> {
  items!: TeamRowResponse[];
  nextCursor!: string | null;
  total!: number;
}

/** Super Admin > Settings: Security, "Who changed what" and Super Admins (V5-23, P1 Security; Phase 2.4). Every change needs a fresh authenticator check. */
@ApiTags('admin')
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class ControlController {
  constructor(
    private readonly security: SecurityService,
    private readonly audit: AuditLogService,
    private readonly team: TeamService,
  ) {}

  @Get('security')
  @ApiOkResponse({ type: SecurityResponse })
  settings(): Promise<SecurityView> {
    return this.security.read();
  }

  @Post('security/two-factor')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async twoFactor(@CurrentMember() admin: AuthMember, @Body() { reason, ...body }: TwoFactorRolesBody): Promise<void> {
    // Plain objects: this is what is stored.
    await this.security.changeTwoFactor(admin, { ...body }, reason);
  }

  @Post('security/devices')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async devices(@CurrentMember() admin: AuthMember, @Body() { reason, ...body }: DeviceLimitsBody): Promise<void> {
    await this.security.changeDevices(admin, { ...body }, reason);
  }

  @Get('audit')
  @ApiOkResponse({ type: AuditPageResponse })
  log(@CurrentMember() admin: AuthMember, @Query() query: AuditQuery): Promise<ListPage<AuditRow>> {
    return this.audit.list(admin, query);
  }

  @Get('team')
  @ApiOkResponse({ type: TeamPageResponse })
  people(@CurrentMember() admin: AuthMember, @Query() query: ListQuery): Promise<ListPage<TeamRow>> {
    return this.team.list(admin, 'SUPER_ADMIN', query);
  }

  @Post('team/super-admins')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async add(@CurrentMember() admin: AuthMember, @Body() body: NewSuperAdminBody): Promise<void> {
    await this.team.add(admin, body);
  }

  @Post('team/:id/close')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async close(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.team.closeAccess(admin, id, body.reason);
  }

  @Post('team/:id/open')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async open(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.team.openAccess(admin, id, body.reason);
  }
}
