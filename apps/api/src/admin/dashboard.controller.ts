import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import type { AuditRow } from './audit-log.service.js';
import { type CityCount, type Dashboard, DashboardService, TODO_KINDS, type TodoKind, type TodoRow, type TodoSummary } from './dashboard.service.js';
import { MemberListResponse } from './members.controller.js';
import type { MemberRole } from './members.service.js';

class TodoQuery extends ListQuery {
  @IsOptional()
  @IsIn(TODO_KINDS)
  kind?: TodoKind;
}
class TodoRowResponse implements TodoRow {
  id!: string;
  kind!: TodoKind;
  memberId!: string;
  fullName!: string;
  email!: string;
  role!: MemberRole;
  city!: string | null;
  at!: string;
}
class TodoPageResponse implements ListPage<TodoRow> {
  items!: TodoRowResponse[];
  nextCursor!: string | null;
  total!: number;
}
class TodoCountsResponse implements Record<TodoKind, number> {
  account!: number;
  rera!: number;
  phone!: number;
  demo!: number;
}
class DashboardResponse implements Dashboard {
  total!: number;
  newThisWeek!: number;
  active!: number;
  held!: number;
  demo!: Dashboard['demo'];
  roles!: Record<MemberRole, number>;
  cities!: CityCount[];
  otherCities!: number;
  joined!: Dashboard['joined'];
  todo!: TodoSummary;
  newest!: MemberListResponse[];
  changes!: AuditRow[];
}

/** Super Admin > Home (P1 Dashboard; Phase 2.7). Read only: every decision is made on its own page. */
@ApiTags('admin')
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('dashboard')
  @ApiOkResponse({ type: DashboardResponse })
  read(@CurrentMember() admin: AuthMember): Promise<Dashboard> {
    return this.dashboard.read(admin);
  }

  @Get('todo/counts')
  @ApiOkResponse({ type: TodoCountsResponse })
  todoCounts(@CurrentMember() admin: AuthMember): Promise<Record<TodoKind, number>> {
    return this.dashboard.todoCounts(admin);
  }

  @Get('todo')
  @ApiOkResponse({ type: TodoPageResponse })
  todo(@CurrentMember() admin: AuthMember, @Query() query: TodoQuery): Promise<ListPage<TodoRow>> {
    return this.dashboard.todo(admin, query);
  }
}
