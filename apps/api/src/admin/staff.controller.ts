import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsIn, IsUUID } from 'class-validator';
import { STAFF_RIGHTS, STAFF_SCOPES, type StaffRight, type StaffScope } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsRoleName } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { NewSuperAdminBody, TeamPageResponse } from './control.controller.js';
import { ReasonBody } from './members.controller.js';
import type { StaffRoleStandard } from './staff-role-defaults.js';
import { type StaffRoleInput, StaffRolesService, type StaffRoleView } from './staff-roles.service.js';
import { type TeamRow, TeamService } from './team.service.js';

class StaffRoleIdBody {
  @IsUUID()
  roleId!: string;
}
class NewStaffBody extends NewSuperAdminBody {
  @IsUUID()
  roleId!: string;
}
class StaffRoleBody implements StaffRoleInput {
  @CleanText()
  @IsRoleName()
  name!: string;

  @IsIn(STAFF_SCOPES)
  scope!: StaffScope;

  /** Only known rights; what staff may never do is not in the list at all. */
  @IsArray()
  @ArrayUnique()
  @IsIn(STAFF_RIGHTS, { each: true })
  rights!: StaffRight[];
}
class StaffRoleStandardResponse implements StaffRoleStandard {
  scope!: StaffScope;
  rights!: StaffRight[];
}
class StaffRoleResponse implements StaffRoleView {
  id!: string;
  key!: string | null;
  name!: string;
  scope!: StaffScope;
  rights!: StaffRight[];
  people!: number;
  standard!: StaffRoleStandardResponse | null;
}

/** Super Admin > Settings > Staff (P1 RBAC, Phase 2.5): staff accounts, their roles and rights. Only Super Admin, never staff. */
@ApiTags('admin')
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class StaffController {
  constructor(
    private readonly team: TeamService,
    private readonly roles: StaffRolesService,
  ) {}

  @Get('staff')
  @ApiOkResponse({ type: TeamPageResponse })
  people(@CurrentMember() admin: AuthMember, @Query() query: ListQuery): Promise<ListPage<TeamRow>> {
    return this.team.list(admin, 'STAFF', query);
  }

  @Post('staff')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async add(@CurrentMember() admin: AuthMember, @Body() body: NewStaffBody): Promise<void> {
    await this.team.add(admin, body);
  }

  @Post('staff/:id/role')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async role(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: StaffRoleIdBody): Promise<void> {
    await this.team.changeRole(admin, id, body.roleId);
  }

  @Post('staff/:id/two-factor-reset')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetTwoFactor(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.team.resetTwoFactor(admin, id, body.reason);
  }

  @Get('staff-roles')
  @ApiOkResponse({ type: [StaffRoleResponse] })
  list(@CurrentMember() admin: AuthMember): Promise<StaffRoleView[]> {
    return this.roles.list(admin);
  }

  @Post('staff-roles')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async create(@CurrentMember() admin: AuthMember, @Body() body: StaffRoleBody): Promise<void> {
    await this.roles.create(admin, { ...body });
  }

  @Post('staff-roles/:id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: StaffRoleBody): Promise<void> {
    await this.roles.change(admin, id, { ...body });
  }
}
