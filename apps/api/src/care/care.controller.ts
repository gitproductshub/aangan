import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { AGAIN_DAYS, LIMITS, TALK_RESULTS, type TalkResult } from '@aangan/validation';
import { MEMBER_ROLES, type MemberRole, STATE_FILTERS, type StateFilter } from '../admin/members.service.js';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { buildCookie, cookieNames } from '../auth/cookies.js';
import { LOOK_MINUTES, LookService } from '../auth/look.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type Locale, LOCALES } from '../common/locale.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanLines, CleanText, IsStaffDays, IsTalkText } from '../common/validators.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type CareLine, type CareMember, CareService, type NewTalk, TALK_KINDS, type TalkKind, type TalkView } from './care.service.js';
import { HelpService } from './help.service.js';

class DaysBody extends ReasonBody {
  @IsStaffDays()
  days!: number;
}
class CodeBody extends ReasonBody {
  /** The language of the email. */
  @IsIn(LOCALES)
  locale!: Locale;
}
interface HttpResponse {
  append(name: string, value: string): void;
}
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

/** The members, for support (P7 "Member"; Phase 9.5): staff with the right, and Super Admin. The steps that change an account (Phase 9.6) each have a right of their own. */
@ApiTags('support')
@Controller('care/members')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('members.view')
export class CareController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly care: CareService,
    private readonly help: HelpService,
    private readonly looks: LookService,
  ) {}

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
  @OrStaffWith('members.view', 'outreach.work')
  @HttpCode(HttpStatus.OK)
  number(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ phone: string | null }> {
    return this.care.phone(by, id);
  }

  @Get(':id/talks')
  @OrStaffWith('members.view', 'outreach.work')
  talks(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() query: ListQuery): Promise<ListPage<TalkView>> {
    return this.care.talks(by, id, query);
  }

  @Post(':id/talks')
  @OrStaffWith('members.view', 'outreach.work')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async write(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: TalkBody): Promise<void> {
    await this.care.write(by, id, body);
  }

  /** Every login of the member ends. */
  @Post(':id/log-out')
  @OrStaffWith('members.login')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logOut(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.help.logOut(by, id, reason);
  }

  /** The Google account behind the login is forgotten. */
  @Post(':id/google-off')
  @OrStaffWith('members.login')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async googleOff(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.help.googleOff(by, id, reason);
  }

  /** The login code once more. */
  @Post(':id/code')
  @OrStaffWith('members.login')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async code(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { locale, reason }: CodeBody): Promise<void> {
    await this.help.sendCode(by, id, locale, reason);
  }

  /** Pending to Active. */
  @Post(':id/open')
  @OrStaffWith('members.activate')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async open(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.help.open(by, id, reason);
  }

  /** Free days, once. */
  @Post(':id/free-days')
  @OrStaffWith('members.demo')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async freeDays(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { days, reason }: DaysBody): Promise<void> {
    await this.help.freeDays(by, id, days, reason);
  }

  /** For at most 7 days. */
  @Post(':id/suspend')
  @OrStaffWith('members.suspend')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async suspend(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { days, reason }: DaysBody): Promise<void> {
    await this.help.suspend(by, id, days, reason);
  }

  /** What staff suspended, opened again. */
  @Post(':id/open-again')
  @OrStaffWith('members.suspend')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async openAgain(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.help.openAgain(by, id, reason);
  }

  /** "View as user": from here on this browser shows the member's screens, for 15 minutes, only to look. */
  @Post(':id/look')
  @OrStaffWith('members.view_as')
  @HttpCode(HttpStatus.NO_CONTENT)
  async look(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    // Super Admin has his own way, with the authenticator code (admin/members/:id/look).
    if (by.role !== 'STAFF') throw new ForbiddenException();
    const token = await this.looks.open(by, id, reason);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).look, token, LOOK_MINUTES * 60));
  }
}
