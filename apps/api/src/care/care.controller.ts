import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { AGAIN_DAYS, LIMITS, TALK_RESULTS, type TalkResult } from '@aangan/validation';
import { MEMBER_ROLES, type MemberRole, STATE_FILTERS, type StateFilter } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanLines, CleanText, IsTalkText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type CareLine, type CareMember, CareService, type NewTalk, TALK_KINDS, type TalkKind, type TalkView } from './care.service.js';

class CareQuery extends ListQuery {
  @IsOptional()
  @IsIn(MEMBER_ROLES)
  role?: MemberRole;

  @IsOptional()
  @IsIn(STATE_FILTERS)
  status?: StateFilter;

  /** Name or business, full phone, whole email, number of a ticket, or the link of a property. */
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search * 3)
  q?: string;
}
class TalkBody implements NewTalk {
  @IsIn(TALK_KINDS)
  kind!: TalkKind;

  @ValidateIf((b: TalkBody) => b.kind !== 'NOTE')
  @IsIn(TALK_RESULTS)
  result?: TalkResult;

  /** A note has always words, a call only when there is something to say. */
  @ValidateIf((b: TalkBody) => b.kind === 'NOTE' || b.words !== undefined)
  @CleanLines()
  @IsTalkText()
  words?: string;

  @IsOptional()
  @IsIn(AGAIN_DAYS)
  again?: number;
}

/** The members, for support (P7 "Member"; Phase 9.5): staff with the right, and Super Admin. Nothing of an account is changed here. */
@ApiTags('support')
@Controller('care/members')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('members.view')
export class CareController {
  constructor(private readonly care: CareService) {}

  @Get()
  list(@CurrentMember() by: AuthMember, @Query() query: CareQuery): Promise<ListPage<CareLine>> {
    return this.care.list(by, query);
  }

  @Get(':id')
  one(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<CareMember> {
    return this.care.one(by, id);
  }

  /** A POST: looking at the full number is written down. */
  @Post(':id/number')
  @HttpCode(HttpStatus.OK)
  number(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ phone: string | null }> {
    return this.care.phone(by, id);
  }

  @Get(':id/talks')
  talks(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() query: ListQuery): Promise<ListPage<TalkView>> {
    return this.care.talks(by, id, query);
  }

  @Post(':id/talks')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async write(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: TalkBody): Promise<void> {
    await this.care.write(by, id, body);
  }
}
