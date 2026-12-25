import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';
import { LIMITS, LISTING_PURPOSES, type ListingPurpose } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, QueueQuery } from '../common/list-page.js';
import { CleanText, IsFreeListings, IsReason } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type AdminListingFull, type AdminListingLine, AdminListingsService, type Decided, type Decision, type ListingNumbers } from './admin-listings.service.js';
import { FREE_LISTINGS, FreeListingsService } from './free-listings.service.js';
import { LISTING_STATES, type ListingState } from './listing-life.js';

class PurposeQuery {
  @IsOptional()
  @IsIn(LISTING_PURPOSES)
  purpose?: ListingPurpose;
}
class AdminListingsQuery extends QueueQuery {
  @IsOptional()
  @IsIn(LISTING_STATES)
  status?: ListingState;

  @IsOptional()
  @IsIn(LISTING_PURPOSES)
  purpose?: ListingPurpose;

  @IsOptional()
  @IsUUID()
  typeId?: string;

  @IsOptional()
  @Matches(/^(other|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/)
  areaId?: string;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
class TogetherBody {
  @IsUUID(undefined, { each: true })
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  ids!: string[];

  @IsIn(['approve', 'reject'])
  action!: Decision;

  /** The owners read it; only for "reject". */
  @ValidateIf((b: TogetherBody) => b.action === 'reject')
  @CleanText()
  @IsReason()
  reason?: string;
}
class OwnerBody extends ReasonBody {
  @IsUUID()
  memberId!: string;
}
class FreeBody {
  @IsFreeListings()
  free!: number;
}

/** Super Admin: the approval queue and all properties (P1 Listing), and how many a customer has for free (P5; Phase 3.4). */
@ApiTags('admin')
@Controller('admin/listings')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminListingsController {
  constructor(
    private readonly listings: AdminListingsService,
    private readonly free: FreeListingsService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  list(@CurrentMember() admin: AuthMember, @Query() query: AdminListingsQuery): Promise<ListPage<AdminListingLine>> {
    return this.listings.list(admin, query);
  }

  @Get('numbers')
  numbers(@CurrentMember() admin: AuthMember, @Query() { purpose }: PurposeQuery): Promise<ListingNumbers> {
    return this.listings.numbers(admin, purpose);
  }

  @Get('settings')
  async settings(): Promise<{ free: number; defaults: { free: number } }> {
    return { free: await this.free.current(), defaults: { free: FREE_LISTINGS } };
  }

  @Post('settings')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { free }: FreeBody): Promise<void> {
    await this.free.change({ userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin) }, free);
  }

  /** Several at once (P1 "Bulk actions"). */
  @Post('together')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  together(@CurrentMember() admin: AuthMember, @Body() { ids, action, reason }: TogetherBody): Promise<Decided> {
    return this.listings.decide(admin, [...new Set(ids)], action, action === 'reject' ? (reason ?? null) : null);
  }

  @Get(':id')
  one(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<AdminListingFull> {
    return this.listings.one(admin, id);
  }

  @Post(':id/approve')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.listings.decideOne(admin, id, 'approve', null);
  }

  /** Also takes down one that is Live. The owner reads the reason. */
  @Post(':id/reject')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.listings.decideOne(admin, id, 'reject', body.reason);
  }

  @Post(':id/owner')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async owner(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: OwnerBody): Promise<void> {
    await this.listings.giveTo(admin, id, body.memberId, body.reason);
  }
}
