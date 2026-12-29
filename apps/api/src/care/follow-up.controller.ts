import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { FOLLOW_LISTS, type FollowList } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { type FollowLine, FollowUpService } from './follow-up.service.js';

class FollowQuery extends ListQuery {
  @IsIn(FOLLOW_LISTS)
  list!: FollowList;

  /** Also those somebody talked to this week, or who said no. */
  @IsOptional()
  @IsIn(['1'])
  everybody?: '1';
}

/** Whom to call (P7 "Member se baat"; Phase 9.9): staff with the right, and Super Admin. How it went is written down like every call. */
@ApiTags('support')
@Controller('follow-up')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('outreach.work')
export class FollowUpController {
  constructor(private readonly follow: FollowUpService) {}

  @Get()
  list(@CurrentMember() by: AuthMember, @Query() { list, everybody, ...page }: FollowQuery): Promise<ListPage<FollowLine>> {
    return this.follow.list(by, list, everybody === '1', page);
  }

  @Get('numbers')
  numbers(@CurrentMember() by: AuthMember): Promise<Record<FollowList, number>> {
    return this.follow.numbers(by);
  }
}
