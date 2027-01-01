import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { IsDay } from '../common/validators.js';
import type { AuditRow } from './audit-log.service.js';
import { type CityCount, type Dashboard, DashboardService, type JoinedView, type SiteNow, TODO_KINDS, type TodoKind, type TodoRow, type TodoSummary } from './dashboard.service.js';
import { MemberListResponse } from './members.controller.js';
import type { MemberRole } from './members.service.js';

class TodoQuery extends ListQuery {
  /** Only the work of this day (India time). */
  @IsOptional()
  @IsDay()
  day?: string;

  @IsOptional()
  @IsIn(TODO_KINDS)
  kind?: TodoKind;
}
class DayQuery {
  @IsOptional()
  @IsDay()
  day?: string;
}
class OneDayQuery {
  @IsDay()
  day!: string;
}
class RangeQuery {
  @IsDay()
  from!: string;

  @IsDay()
  to!: string;
}
class JoinedResponse implements JoinedView {
  by!: JoinedView['by'];
  days!: JoinedView['days'];
}
class TodoSummaryResponse implements TodoSummary {
  counts!: TodoSummary['counts'];
  late!: TodoSummary['late'];
  oldest!: TodoSummary['oldest'];
  first!: TodoRowResponse[];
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
  listing!: number;
  project!: number;
  ticket!: number;
  complaint!: number;
  rera!: number;
  shop!: number;
  review!: number;
  locker!: number;
  payment!: number;
  ad!: number;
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
  leads!: Dashboard['leads'];
  site!: SiteNow;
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
  todoCounts(@CurrentMember() admin: AuthMember, @Query() query: DayQuery): Promise<Record<TodoKind, number>> {
    return this.dashboard.todoCounts(admin, query.day);
  }

  /** The to-do card for a day picked in the calendar. */
  @Get('todo/day')
  @ApiOkResponse({ type: TodoSummaryResponse })
  todoDay(@CurrentMember() admin: AuthMember, @Query() query: OneDayQuery): Promise<TodoSummary> {
    return this.dashboard.todoDay(admin, query.day);
  }

  /** New members from one day to another, for the chart. */
  @Get('dashboard/joined')
  @ApiOkResponse({ type: JoinedResponse })
  joined(@CurrentMember() admin: AuthMember, @Query() query: RangeQuery): Promise<JoinedView> {
    return this.dashboard.joinedBetween(admin, query.from, query.to);
  }

  @Get('todo')
  @ApiOkResponse({ type: TodoPageResponse })
  todo(@CurrentMember() admin: AuthMember, @Query() query: TodoQuery): Promise<ListPage<TodoRow>> {
    return this.dashboard.todo(admin, query);
  }
}
