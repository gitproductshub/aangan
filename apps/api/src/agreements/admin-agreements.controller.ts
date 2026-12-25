import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { LIMITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText } from '../common/validators.js';
import { type AdminAgreementFilter, type AdminAgreementFull, type AdminAgreementLine, AdminAgreementsService, type AgreementNumbers } from './admin-agreements.service.js';
import { type Stand, STANDS } from './agreement-state.js';

class TestQuery {
  /** The agreements of the test accounts ("Switch panel"). */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}
class AdminAgreementsQuery extends ListQuery implements AdminAgreementFilter {
  @IsOptional()
  @IsIn(STANDS)
  stand?: Stand;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;

  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}

/** Super Admin reads the records; nobody changes one, so there is no other route here (V4-6). */
@ApiTags('admin')
@Controller('admin/agreements')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminAgreementsController {
  constructor(private readonly agreements: AdminAgreementsService) {}

  @Get()
  list(@CurrentMember() admin: AuthMember, @Query() query: AdminAgreementsQuery): Promise<ListPage<AdminAgreementLine>> {
    return this.agreements.list(admin, query);
  }

  @Get('numbers')
  numbers(@CurrentMember() admin: AuthMember, @Query() { test }: TestQuery): Promise<AgreementNumbers> {
    return this.agreements.numbers(admin, test);
  }

  @Get(':id')
  one(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<AdminAgreementFull> {
    return this.agreements.one(admin, id);
  }
}
