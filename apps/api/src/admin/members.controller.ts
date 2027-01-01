import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags, PickType } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { CUSTOMER_KINDS, type CustomerKind, LIMITS, PAGE_SIZES, type PlanTerms } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { ListQuery } from '../common/list-page.js';
import { CleanText, IsCity, IsOtpCode, IsReason, IsSuspendDays } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import {
  type ApprovalsPage,
  type ApprovalsSummary,
  type ApprovedTogether,
  MEMBER_ROLES,
  type ClosedView,
  type MemberDetail,
  type MemberDevice,
  type MemberHistory,
  type MemberListView,
  type MemberRole,
  type MembersPage,
  MembersService,
  type MembersSummary,
  type MemberState,
  type MemberView,
  type OldEmail,
  QUEUE_CHECKS,
  type QueueCheck,
  type QueueView,
  STATE_FILTERS,
  type StateFilter,
} from './members.service.js';

class SearchQuery extends ListQuery {
  @IsOptional()
  @IsIn(MEMBER_ROLES)
  role?: MemberRole;

  /** Part of a name, the start of an email, or a full 10-digit phone number. */
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}

class MembersQuery extends SearchQuery {
  @IsOptional()
  @IsIn(STATE_FILTERS)
  status?: StateFilter;

  /** Members of one city (a line of the dashboard). */
  @IsOptional()
  @CleanText()
  @IsCity()
  city?: string;

  /** Customers who buy, sell, rent, farm, or look for industry (Phase 3.1). */
  @IsOptional()
  @IsIn(CUSTOMER_KINDS)
  kind?: CustomerKind;
}

class ApprovalsQuery extends SearchQuery {
  /** Only the accounts with a warning, or only the ones without. */
  @IsOptional()
  @IsIn(QUEUE_CHECKS)
  check?: QueueCheck;

  /** Only those who wait a day or longer (the dashboard's to-do card). */
  @IsOptional()
  @IsIn(['1'])
  late?: '1';
}
class ApprovalsSummaryQuery extends PickType(ApprovalsQuery, ['late']) {}

class ApproveBody {
  /** "demo" = the role's demo days from today; "active" = no demo, the account is simply open. */
  @IsIn(['demo', 'active'])
  as!: 'demo' | 'active';
}

/** At most one full page of the list (100). */
class ApproveTogetherBody extends ApproveBody {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(Math.max(...PAGE_SIZES))
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ids!: string[];
}

export class ReasonBody {
  @CleanText()
  @IsReason()
  reason!: string;
}

export class SuspendBody extends ReasonBody {
  /** Opens by itself after so many days; left out = until Super Admin opens it. */
  @IsOptional()
  @IsSuspendDays()
  days?: number;
}

class CodeBody {
  @IsOtpCode()
  code!: string;
}

class MemberResponse implements MemberView {
  id!: string;
  fullName!: string;
  role!: MemberRole;
  status!: MemberState;
  city!: string | null;
  createdAt!: string;
  demoDaysLeft!: number | null;
  suspendedUntil!: string | null;
  emailVerified!: boolean;
  phoneVerified!: boolean;
  flags!: string[];
  rejected!: boolean;
}

export class MemberListResponse extends MemberResponse implements MemberListView {
  email!: string;
}

export class MembersResponse implements MembersPage {
  items!: MemberListResponse[];
  nextCursor!: string | null;
  /** Members that match the filters. */
  total!: number;
}

class MembersSummaryResponse implements MembersSummary {
  total!: number;
  newThisWeek!: number;
  waiting!: number;
  flagged!: number;
  oldestWaitingAt!: string | null;
  active!: number;
  held!: number;
  roles!: Record<MemberRole, number>;
}

class ApprovalResponse extends MemberListResponse implements QueueView {
  demoDays!: number | null;
}

class ApprovalsResponse implements ApprovalsPage {
  items!: ApprovalResponse[];
  nextCursor!: string | null;
  total!: number;
}

class ApprovalsSummaryResponse implements ApprovalsSummary {
  total!: number;
  roles!: Record<MemberRole, number>;
}

class ApprovedTogetherResponse implements ApprovedTogether {
  approved!: number;
  skipped!: number;
}

class MemberDetailResponse extends MemberResponse implements MemberDetail {
  email!: string;
  phone!: string | null;
  rera!: { verified: string | null; waiting: string | null };
  team!: { ownerId: string; company: string | null; role: string } | null;
  kinds!: string[];
  /** The plan he has, or the last one he had (Phase 11.8). */
  plan!: { name: PlanTerms['name']; until: string } | null;
  demoTotalDays!: number | null;
  demoEndsAt!: string | null;
  demoDays!: number | null;
  twoFactorOn!: boolean;
  devicesLoggedIn!: number;
  devices!: MemberDevice[];
  oldEmails!: OldEmail[];
  mergedInto!: { id: string; fullName: string } | null;
  closed!: ClosedView | null;
  lastSeenAt!: string | null;
  history!: MemberHistory[];
}

/**
 * Super Admin > Members and Approvals (P1 Members / Demo, V5-21; Phase 2.1). Suspend, block and opening an account again
 * need a reason and a fresh authenticator check (403 TWO_FACTOR_REQUIRED -> POST admin/2fa/confirm, then again).
 */
@ApiTags('admin')
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class MembersController {
  constructor(
    private readonly members: MembersService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get('members')
  @ApiOkResponse({ type: MembersResponse })
  list(@CurrentMember() admin: AuthMember, @Query() query: MembersQuery): Promise<MembersPage> {
    return this.members.list(admin, query);
  }

  /** Before `members/:id`, so "summary" is not read as an id. */
  @Get('members/summary')
  @ApiOkResponse({ type: MembersSummaryResponse })
  summary(@CurrentMember() admin: AuthMember): Promise<MembersSummary> {
    return this.members.summary(admin);
  }

  @Get('members/:id')
  @ApiOkResponse({ type: MemberDetailResponse })
  detail(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<MemberDetail> {
    return this.members.detail(admin, id);
  }

  @Get('approvals')
  @ApiOkResponse({ type: ApprovalsResponse })
  approvals(@CurrentMember() admin: AuthMember, @Query() query: ApprovalsQuery): Promise<ApprovalsPage> {
    return this.members.approvals(admin, query);
  }

  @Get('approvals/summary')
  @ApiOkResponse({ type: ApprovalsSummaryResponse })
  approvalsSummary(@CurrentMember() admin: AuthMember, @Query() query: ApprovalsSummaryQuery): Promise<ApprovalsSummary> {
    return this.members.approvalsSummary(admin, query.late);
  }

  @Post('approvals/approve')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ApprovedTogetherResponse })
  approveTogether(@CurrentMember() admin: AuthMember, @Body() body: ApproveTogetherBody): Promise<ApprovedTogether> {
    return this.members.approveTogether(admin, body.ids, body.as);
  }

  @Post('members/:id/approve')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ApproveBody): Promise<void> {
    await this.members.approve(admin, id, body.as);
  }

  @Post('members/:id/reject')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.members.reject(admin, id, body.reason);
  }

  @Post('members/:id/suspend')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async suspend(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: SuspendBody): Promise<void> {
    await this.members.hold(admin, id, 'SUSPENDED', body.reason, body.days);
  }

  @Post('members/:id/block')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async block(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.members.hold(admin, id, 'BLOCKED', body.reason);
  }

  @Post('members/:id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.members.restore(admin, id, body.reason);
  }

  /** The authenticator code again, before a big change: valid 5 minutes for this login only. As test staff it is the Super Admin's own code. */
  @Post('2fa/confirm')
  @Roles('SUPER_ADMIN', 'STAFF')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async confirm(@CurrentMember() admin: AuthMember, @Body() body: CodeBody): Promise<void> {
    await this.twoFactor.confirmAgain(admin, body.code);
  }
}
