import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { LIMITS } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, QueueQuery } from '../common/list-page.js';
import { CleanText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type AdminProjectFull, type AdminProjectLine, AdminProjectsService, type ProjectNumbers } from './admin-projects.service.js';
import { PROJECT_STATES, type ProjectState } from './project-view.js';

class AdminProjectsQuery extends QueueQuery {
  @IsOptional()
  @IsIn(PROJECT_STATES)
  status?: ProjectState;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;

  /** The projects of the test accounts ("Switch panel"). */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}

/** Super Admin: every project of the builders, and the decision about it (Phase 6.2). */
@ApiTags('admin')
@Controller('admin/projects')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminProjectsController {
  constructor(private readonly projects: AdminProjectsService) {}

  @Get()
  list(@CurrentMember() admin: AuthMember, @Query() query: AdminProjectsQuery): Promise<ListPage<AdminProjectLine>> {
    return this.projects.list(admin, query);
  }

  @Get('numbers')
  numbers(@CurrentMember() admin: AuthMember): Promise<ProjectNumbers> {
    return this.projects.numbers(admin);
  }

  @Get(':id')
  one(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<AdminProjectFull> {
    return this.projects.one(admin, id);
  }

  @Post(':id/approve')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.projects.decide(admin, id, 'approve', null);
  }

  /** Also takes down one that is up. The builder reads the reason. */
  @Post(':id/reject')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.projects.decide(admin, id, 'reject', body.reason);
  }
}
