import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { COMPLAINT_ENDS, COMPLAINT_KINDS, type ComplaintEnd, type ComplaintKind } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanLines, IsAanganEmail, IsIndianMobile, IsStaffDays, IsTicketText, Trim } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { COMPLAINT_VIEWS, type ComplaintFull, type ComplaintLine, ComplaintsService, type ComplaintView, type Decision } from './complaints.service.js';

class ComplaintsQuery extends ListQuery {
  @IsIn(COMPLAINT_VIEWS)
  view!: ComplaintView;

  @IsOptional()
  @IsIn(COMPLAINT_KINDS)
  kind?: ComplaintKind;

  /** Super Admin: those of the test accounts instead of the real ones. */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}
class ComplaintNumbersQuery {
  /** Super Admin: those of the test accounts instead of the real ones. */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}
class WhomBody {
  /** The 10 digits, or the whole email. */
  @IsOptional()
  @IsIndianMobile()
  phone?: string;

  @IsOptional()
  @Trim()
  @IsAanganEmail()
  email?: string;
}
class AddBody extends WhomBody {
  @IsUUID()
  ticketId!: string;

  @IsIn(COMPLAINT_KINDS)
  kind!: ComplaintKind;
}
class SendOnBody {
  @CleanLines()
  @IsTicketText()
  words!: string;
}
class DecideBody extends ReasonBody implements Decision {
  @IsIn(COMPLAINT_ENDS)
  outcome!: ComplaintEnd;

  @ValidateIf((b: DecideBody) => b.outcome === 'WARNED')
  @CleanLines()
  @IsTicketText()
  warning?: string;

  @IsOptional()
  @CleanLines()
  @IsTicketText()
  answer?: string;

  @ValidateIf((b: DecideBody) => b.outcome === 'SUSPENDED')
  @IsStaffDays()
  days?: number;

  @ValidateIf((b: DecideBody) => b.outcome === 'RATING_OUT')
  @IsUUID()
  ratingId?: string;
}

/** The queue of the complaints (P7 "Complaint aur report"; Phase 9.9): staff with the right, and Super Admin. */
@ApiTags('support')
@Controller('complaints')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('complaints.work')
export class ComplaintsController {
  constructor(private readonly complaints: ComplaintsService) {}

  @Get()
  list(@CurrentMember() by: AuthMember, @Query() { view, kind, test, ...page }: ComplaintsQuery): Promise<ListPage<ComplaintLine>> {
    return this.complaints.list(by, view, kind, test === '1', page);
  }

  @Get('numbers')
  numbers(@CurrentMember() by: AuthMember, @Query() { test }: ComplaintNumbersQuery): Promise<{ open: number; sent: number }> {
    return this.complaints.numbers(by, test === '1');
  }

  /** Out of a ticket. */
  @Post()
  @Idempotent()
  add(@CurrentMember() by: AuthMember, @Body() { ticketId, kind, ...whom }: AddBody): Promise<{ id: string }> {
    return this.complaints.add(by, ticketId, kind, whom);
  }

  @Get(':id')
  one(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ComplaintFull> {
    return this.complaints.one(by, id);
  }

  @Post(':id/about')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async about(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() whom: WhomBody): Promise<void> {
    await this.complaints.about(by, id, whom);
  }

  @Post(':id/send-on')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async sendOn(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { words }: SendOnBody): Promise<void> {
    await this.complaints.sendOn(by, id, words);
  }

  @Post(':id/decide')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async decide(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: DecideBody): Promise<void> {
    await this.complaints.decide(by, id, body);
  }
}
