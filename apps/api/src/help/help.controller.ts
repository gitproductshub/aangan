import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateBy, ValidateIf } from 'class-validator';
import { type Furnishing, FURNISHINGS, isNeedNote, LIMITS, LISTING_PURPOSES, type ListingPurpose, type Possession, POSSESSIONS, REPORT_REASONS, type ReportReason, SEARCH_BHK, type Tenant, TENANTS, type Zone, ZONES } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsReason, IsRupees, OrNull } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type MyReferrals, ReferralService } from './referral.service.js';
import { ReportsService } from './reports.service.js';
import { type Need, type NeedInput, RequirementsService } from './requirements.service.js';
import { PublicWords } from '../words/public-words.decorator.js';

/** null = not answered; the field itself is always sent. */
class NeedBody implements NeedInput {
  @IsIn(LISTING_PURPOSES)
  purpose!: ListingPurpose;

  @IsUUID()
  typeId!: string;

  @IsUUID()
  cityId!: string;

  @OrNull()
  @IsUUID()
  areaId!: string | null;

  @OrNull()
  @IsRupees()
  @ValidateBy({ name: 'budget', validator: { validate: (min, args) => min <= (args?.object as NeedBody).max, defaultMessage: () => 'budget' } })
  min!: number | null;

  @IsRupees()
  max!: number;

  @OrNull()
  @IsIn(SEARCH_BHK)
  bhk!: number | null;

  @OrNull()
  @IsIn(FURNISHINGS)
  furnishing!: Furnishing | null;

  @OrNull()
  @IsIn(TENANTS)
  tenant!: Tenant | null;

  @OrNull()
  @IsIn(POSSESSIONS)
  possession!: Possession | null;

  @OrNull()
  @IsIn(ZONES)
  zone!: Zone | null;

  @IsBoolean()
  road!: boolean;

  @OrNull()
  @CleanText()
  @ValidateBy({ name: 'needNote', validator: { validate: isNeedNote, defaultMessage: () => 'note' } })
  note!: string | null;
}
class NeedsQuery extends ListQuery {
  @IsOptional()
  @IsIn(['1'])
  closed?: '1';
}
class OpenBody {
  @IsBoolean()
  open!: boolean;
}
class ReportBody {
  @IsUUID()
  listingId!: string;

  @IsIn(REPORT_REASONS)
  reason!: ReportReason;

  /** "Something else" has to be said in words. */
  @ValidateIf((b: ReportBody) => b.reason === 'OTHER' || !!b.note)
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.reason)
  @IsReason()
  note?: string;
}

/** Help of the customer (P5, Common p3; Phase 3.8): what he looks for, "something is wrong", and his friends. */
@ApiTags('help')
@Controller()
@Feature('requirements')
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER')
export class HelpController {
  constructor(
    private readonly needs: RequirementsService,
    private readonly reports: ReportsService,
    private readonly referral: ReferralService,
  ) {}

  @Get('requirements')
  @Roles('CUSTOMER', 'DEVELOPER')
  @ForALook()
  list(@CurrentMember() member: AuthMember, @Query() { closed, ...page }: NeedsQuery): Promise<ListPage<Need>> {
    return this.needs.list(member, closed !== '1', page);
  }

  @Get('requirements/:id')
  @Roles('CUSTOMER', 'DEVELOPER')
  @ForALook()
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<Need> {
    return this.needs.one(member, id);
  }

  @Post('requirements')
  @PublicWords()
  @Roles('CUSTOMER', 'DEVELOPER')
  @Idempotent()
  add(@CurrentMember() member: AuthMember, @Body() body: NeedBody): Promise<{ id: string }> {
    return this.needs.add(member, body);
  }

  @Post('requirements/:id')
  @PublicWords()
  @Roles('CUSTOMER', 'DEVELOPER')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: NeedBody): Promise<void> {
    await this.needs.change(member, id, body);
  }

  @Post('requirements/:id/open')
  @Roles('CUSTOMER', 'DEVELOPER')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async setOpen(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { open }: OpenBody): Promise<void> {
    await this.needs.setOpen(member, id, open);
  }

  @Post('reports')
  @Feature('find')
  @Roles('CUSTOMER', 'DEVELOPER')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async report(@CurrentMember() member: AuthMember, @Body() { listingId, reason, note }: ReportBody): Promise<void> {
    await this.reports.report(member, listingId, reason, note || null);
  }

  /** Also "dusre dalal ko" (P4 Commission; Phase 5.8). */
  @Get('referral')
  @Feature('friends')
  @Roles('CUSTOMER', 'BROKER')
  friends(@CurrentMember() member: AuthMember): Promise<MyReferrals> {
    return this.referral.mine(member);
  }
}
