import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { LIMITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { CleanText, IsOtpCode, IsReason } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import {
  type ApprovalsPage,
  type ApprovalView,
  MEMBER_ROLES,
  MEMBER_STATES,
  type MemberDetail,
  type MemberHistory,
  type MemberRole,
  type MembersPage,
  MembersService,
  type MemberState,
  type MemberView,
} from './members.service.js';

class MembersQuery {
  @IsOptional()
  @IsIn(MEMBER_ROLES)
  role?: MemberRole;

  @IsOptional()
  @IsIn(MEMBER_STATES)
  status?: MemberState;

  /** Part of a name, the start of an email, or a full 10-digit phone number. */
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;

  /** `nextCursor` of the page before. */
  @IsOptional()
  @IsUUID()
  cursor?: string;
}

class CursorQuery {
  @IsOptional()
  @IsUUID()
  cursor?: string;
}

class ApproveBody {
  /** "demo" = the role's demo days from today; "active" = no demo, the account is simply open. */
  @IsIn(['demo', 'active'])
  as!: 'demo' | 'active';
}

class ReasonBody {
  @CleanText()
  @IsReason()
  reason!: string;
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
  emailVerified!: boolean;
  phoneVerified!: boolean;
  flags!: string[];
  rejected!: boolean;
}

class MembersResponse implements MembersPage {
  items!: MemberResponse[];
  nextCursor!: string | null;
  /** Members that match the filters; only on the first page. */
  total!: number | null;
}

class ApprovalResponse extends MemberResponse implements ApprovalView {
  demoDays!: number | null;
}

class ApprovalsResponse implements ApprovalsPage {
  items!: ApprovalResponse[];
  nextCursor!: string | null;
  total!: number | null;
}

class MemberDetailResponse extends MemberResponse implements MemberDetail {
  email!: string;
  phone!: string | null;
  demoTotalDays!: number | null;
  demoEndsAt!: string | null;
  demoDays!: number | null;
  twoFactorOn!: boolean;
  devicesLoggedIn!: number;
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

  @Get('members/:id')
  @ApiOkResponse({ type: MemberDetailResponse })
  detail(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<MemberDetail> {
    return this.members.detail(admin, id);
  }

  @Get('approvals')
  @ApiOkResponse({ type: ApprovalsResponse })
  approvals(@CurrentMember() admin: AuthMember, @Query() query: CursorQuery): Promise<ApprovalsPage> {
    return this.members.approvals(admin, query.cursor);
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
  async suspend(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.members.hold(admin, id, 'SUSPENDED', body.reason);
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

  /** The authenticator code again, before a big change: valid 5 minutes for this login only. */
  @Post('2fa/confirm')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async confirm(@CurrentMember() admin: AuthMember, @Body() body: CodeBody): Promise<void> {
    await this.twoFactor.confirmAgain(admin, body.code);
  }
}
