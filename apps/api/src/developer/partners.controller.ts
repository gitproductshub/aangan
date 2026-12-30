import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, ValidateBy } from 'class-validator';
import { type AreaUnit, ENQUIRY_STATES, type EnquiryState, type InvestAsk, type LandAsk, landSizeFits, LIMITS, PARTNER_KINDS, partnerAnswerOk, type PartnerKind } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type MyAsk, type PartnerFull, type PartnerLine, type PartnerPage, PartnersService } from './partners.service.js';

/** The rules of the shared schema, so the form and the server say the same. */
const Answer = (field: keyof InvestAsk | keyof LandAsk) => ValidateBy({ name: field, validator: { validate: (value) => partnerAnswerOk(field, value), defaultMessage: () => field } });

class InvestBody implements InvestAsk {
  @CleanText()
  @Answer('words')
  words!: string | null;

  @Answer('amount')
  amount!: number | null;
}
class LandBody implements LandAsk {
  @CleanText()
  @Answer('words')
  words!: string | null;

  @CleanText()
  @Answer('place')
  place!: string;

  @Answer('size')
  size!: number | null;

  @Answer('unit')
  unit!: AreaUnit | null;
}
class PartnersQuery extends ListQuery {
  @IsIn(PARTNER_KINDS)
  kind!: PartnerKind;

  @IsOptional()
  @IsIn(ENQUIRY_STATES)
  status?: EnquiryState;
}
class StatusBody {
  @IsIn(ENQUIRY_STATES)
  status!: EnquiryState;
}
class NoteBody {
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.note)
  text!: string;
}

/** Whoever wants to invest in a project of a developer, or has land to build on together (P3 Investor; Phase 7.7). Staff never. */
@ApiTags('partners')
@Controller('partners')
@Feature('enquiries')
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')
export class PartnersController {
  constructor(private readonly partners: PartnersService) {}

  @Get()
  mine(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<MyAsk>> {
    return this.partners.mine(member, page);
  }

  @Get('projects/:id')
  project(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<PartnerPage> {
    return this.partners.page(member, 'INVEST', id);
  }

  @Get('companies/:id')
  company(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<PartnerPage> {
    return this.partners.page(member, 'LAND', id);
  }

  @Post('projects/:id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async invest(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { words, amount }: InvestBody): Promise<void> {
    await this.partners.ask(member, 'INVEST', id, { words, amount });
  }

  @Post('companies/:id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async land(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { words, place, size, unit }: LandBody): Promise<void> {
    if (!landSizeFits({ size, unit })) throw new BadRequestException();
    await this.partners.ask(member, 'LAND', id, { words, place, size, unit });
  }
}

/** Who asked this developer. */
@ApiTags('developer')
@Controller('developer/partners')
@Feature('enquiries')
@UseGuards(SessionGuard, RolesGuard)
@Roles('DEVELOPER')
export class DeveloperPartnersController {
  constructor(private readonly partners: PartnersService) {}

  @Get()
  list(@CurrentMember() member: AuthMember, @Query() { kind, status, ...page }: PartnersQuery): Promise<ListPage<PartnerLine>> {
    return this.partners.list(member, kind, status, page);
  }

  @Get(':id')
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<PartnerFull> {
    return this.partners.one(member, id);
  }

  @Post(':id/opened')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async opened(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.partners.opened(member, id);
  }

  @Post(':id/status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async status(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { status }: StatusBody): Promise<void> {
    await this.partners.setStatus(member, id, status);
  }

  @Post(':id/note')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async note(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { text }: NoteBody): Promise<void> {
    await this.partners.setNote(member, id, text);
  }
}
