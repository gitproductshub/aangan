import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { CUSTOMER_VISIT_STATES, type CustomerVisitState, ENQUIRY_STATES, type EnquiryState, LIMITS, LISTING_PURPOSES, type ListingPurpose, SEARCH_BHK } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForAPrivateLook } from '../auth/look.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsCallTime, IsContactPhone, IsFullName, IsNote, IsRupees, IsVisitTime, OrNull } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import type { OpenLine } from '../listings/open-view.js';
import type { CustomerInput } from './broker-book.js';
import { type BrokerDay, type CustomerFull, type CustomerLine, CustomersService } from './customers.service.js';

class CustomersQuery extends ListQuery {
  @IsOptional()
  @IsIn(ENQUIRY_STATES)
  status?: EnquiryState;

  @IsOptional()
  @IsIn(['1'])
  due?: '1';

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
class CustomerBody implements CustomerInput {
  @CleanText()
  @IsFullName()
  name!: string;

  @OrNull()
  @IsContactPhone()
  phone!: string | null;

  @IsIn(LISTING_PURPOSES)
  purpose!: ListingPurpose;

  @OrNull()
  @IsUUID()
  typeId!: string | null;

  @OrNull()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.city)
  areaText!: string | null;

  @OrNull()
  @IsIn(SEARCH_BHK)
  bhk!: number | null;

  @OrNull()
  @IsRupees()
  max!: number | null;
}
class EnquiryBody {
  @IsUUID()
  enquiryId!: string;
}
class StatusBody {
  @IsIn(ENQUIRY_STATES)
  status!: EnquiryState;
}
class CallBody {
  @OrNull()
  @IsCallTime()
  at!: string | null;

  @OrNull()
  @CleanText()
  @IsNote()
  about!: string | null;

  @OrNull()
  @CleanText()
  @IsNote()
  note!: string | null;

  @IsBoolean()
  called!: boolean;
}
class NoteBody {
  @CleanText()
  @IsNote()
  text!: string;
}
class PlanBody {
  @IsVisitTime()
  at!: string;

  @OrNull()
  @IsUUID()
  listingId!: string | null;

  /** Needed when it is no property of Aangan. */
  @ValidateIf((body: PlanBody) => body.listingId === null)
  @CleanText()
  @IsNote()
  place!: string | null;
}
class VisitStateBody {
  @IsIn(CUSTOMER_VISIT_STATES)
  state!: CustomerVisitState;
}

/** The customers of the logged-in broker (P4 "Lead aur deal"; Phase 5.3). Nobody else has a route to them. */
@ApiTags('broker')
@Controller('broker/customers')
@Feature('customers')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BROKER')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ForAPrivateLook()
  list(@CurrentMember() member: AuthMember, @Query() { status, due, q, ...page }: CustomersQuery): Promise<ListPage<CustomerLine>> {
    return this.customers.list(member, { status, q, due: due === '1' }, page);
  }

  @Get('number')
  @ForAPrivateLook()
  number(@CurrentMember() member: AuthMember): Promise<{ today: number; notes: number }> {
    return this.customers.number(member);
  }

  @Get('day')
  @ForAPrivateLook()
  day(@CurrentMember() member: AuthMember): Promise<BrokerDay> {
    return this.customers.day(member);
  }

  @Get('places')
  @ForAPrivateLook()
  places(@CurrentMember() member: AuthMember): Promise<OpenLine[]> {
    return this.customers.places(member);
  }

  @Get('of-enquiry/:id')
  @ForAPrivateLook()
  ofEnquiry(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ id: string | null }> {
    return this.customers.ofEnquiry(member, id);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  add(@CurrentMember() member: AuthMember, @Body() body: CustomerBody): Promise<{ id: string; known: boolean }> {
    return this.customers.add(member, body);
  }

  @Post('from-enquiry')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  fromEnquiry(@CurrentMember() member: AuthMember, @Body() { enquiryId }: EnquiryBody): Promise<{ id: string; known: boolean }> {
    return this.customers.fromEnquiry(member, enquiryId);
  }

  @Get(':id')
  @ForAPrivateLook()
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<CustomerFull> {
    return this.customers.one(member, id);
  }

  @Post(':id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: CustomerBody): Promise<void> {
    await this.customers.change(member, id, body);
  }

  @Post(':id/status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async status(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { status }: StatusBody): Promise<void> {
    await this.customers.setStatus(member, id, status);
  }

  @Post(':id/call')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async call(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { at, ...body }: CallBody): Promise<void> {
    await this.customers.call(member, id, { at: at ? new Date(at) : null, about: body.about ?? null, note: body.note ?? null, called: body.called });
  }

  @Post(':id/notes')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async note(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { text }: NoteBody): Promise<void> {
    await this.customers.note(member, id, text);
  }

  @Post(':id/notes/:noteId')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async changeNote(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('noteId', ParseUUIDPipe) noteId: string, @Body() { text }: NoteBody): Promise<void> {
    await this.customers.note(member, id, text, noteId);
  }

  /** One of the two: a property of Aangan, or a place in his own words. */
  @Post(':id/visits')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async visit(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { at, listingId, place }: PlanBody): Promise<void> {
    await this.customers.visit(member, id, new Date(at), { listingId, place });
  }

  @Post(':id/visits/:visitId')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async visitState(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('visitId', ParseUUIDPipe) visitId: string, @Body() { state }: VisitStateBody): Promise<void> {
    await this.customers.setVisit(member, id, visitId, state);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.customers.remove(member, id);
  }

  @Post(':id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.customers.restore(member, id);
  }
}
