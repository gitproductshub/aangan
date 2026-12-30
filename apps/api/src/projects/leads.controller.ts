import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { ENQUIRY_STATES, type EnquiryState, LIMITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard, Team } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsContactPhone, IsFullName, IsVisitTime, OrNull } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type LeadFilter, type LeadFull, type LeadLine, type LeadNumbers, type LeadPerson, LeadsService, type NewLead, type VisitLine } from './leads.service.js';

class LeadsQuery extends ListQuery implements LeadFilter {
  @IsOptional()
  @IsIn(ENQUIRY_STATES)
  status?: EnquiryState;

  @IsOptional()
  @IsIn(['1'])
  free?: '1';

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsUUID()
  to?: string;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
class NewLeadBody implements NewLead {
  @IsUUID()
  projectId!: string;

  @CleanText()
  @IsFullName()
  name!: string;

  @IsContactPhone()
  phone!: string;

  @OrNull()
  @IsUUID()
  to!: string | null;
}
class GiveBody {
  @OrNull()
  @IsUUID()
  to!: string | null;
}
class StatusBody {
  @IsIn(ENQUIRY_STATES)
  status!: EnquiryState;
}
class TextBody {
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.note)
  text!: string;
}
class VisitBody {
  @IsVisitTime()
  at!: string;
}
class AnswerBody {
  /** The time that was on the screen: another one was proposed meanwhile = nothing happens. */
  @IsString()
  @MaxLength(30)
  at!: string;

  @IsBoolean()
  yes!: boolean;
}
class UnitBody {
  @IsUUID()
  unitId!: string;
}
class VisitsQuery {
  /** "2026-12-27", a day in India. */
  @Matches(/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  from!: string;

  /** Up to a page of a calendar: six weeks. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(42)
  days!: number;
}

/** Customers of a builder's company and their visits (P2 "Lead aur sales"; Phase 6.5): Sales has only the ones given to him. A developer has one account: he reads and answers who asked (Phase 7.3), nothing is given to anybody. */
@ApiTags('builder')
@Controller('builder')
@Feature('enquiries')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER', 'DEVELOPER')
@Team('MANAGER', 'SALES')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get('leads')
  list(@CurrentMember() member: AuthMember, @Query() { status, free, projectId, to, q, ...page }: LeadsQuery): Promise<ListPage<LeadLine>> {
    return this.leads.list(member, { status, free, projectId, to, q }, page);
  }

  @Get('leads/numbers')
  numbers(@CurrentMember() member: AuthMember): Promise<LeadNumbers> {
    return this.leads.numbers(member);
  }

  @Get('leads/people')
  @Roles('BUILDER')
  @Team('MANAGER')
  people(@CurrentMember() member: AuthMember): Promise<LeadPerson[]> {
    return this.leads.people(member);
  }

  @Get('visits')
  @Roles('BUILDER')
  visits(@CurrentMember() member: AuthMember, @Query() { from, days }: VisitsQuery): Promise<VisitLine[]> {
    return this.leads.visits(member, new Date(`${from}T00:00:00+05:30`), days);
  }

  @Post('leads')
  @Roles('BUILDER')
  @Idempotent()
  add(@CurrentMember() member: AuthMember, @Body() body: NewLeadBody): Promise<{ id: string }> {
    return this.leads.add(member, body);
  }

  @Get('leads/:id')
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<LeadFull> {
    return this.leads.one(member, id);
  }

  @Post('leads/:id/give')
  @Roles('BUILDER')
  @Team('MANAGER')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async give(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { to }: GiveBody): Promise<void> {
    await this.leads.give(member, id, to);
  }

  @Post('leads/:id/opened')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async opened(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.leads.opened(member, id);
  }

  @Post('leads/:id/status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async status(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { status }: StatusBody): Promise<void> {
    await this.leads.setStatus(member, id, status);
  }

  @Post('leads/:id/note')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async note(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { text }: TextBody): Promise<void> {
    await this.leads.setNote(member, id, text);
  }

  @Post('leads/:id/visit')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async visit(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { at }: VisitBody): Promise<void> {
    await this.leads.propose(member, id, new Date(at));
  }

  @Post('leads/:id/visit/answer')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async answer(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { at, yes }: AnswerBody): Promise<void> {
    await this.leads.answer(member, id, new Date(at), yes);
  }

  /** Units are booked by the owner and a manager (Phase 6.4). */
  @Post('leads/:id/unit')
  @Team('MANAGER')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async book(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { unitId }: UnitBody): Promise<void> {
    await this.leads.book(member, id, unitId);
  }
}
