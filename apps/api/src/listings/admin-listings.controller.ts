import type { IncomingMessage } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags, OmitType } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { FILE_RULES, LIMITS, LISTING_PURPOSES, type ListingPurpose } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, QueueQuery } from '../common/list-page.js';
import { CleanText, IsFreeListings, IsPerDay, IsReason, IsVideoMinutes } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type AdminListingFull, type AdminListingLine, AdminListingsService, type Decided, type Decision, type ListingNumbers } from './admin-listings.service.js';
import { FREE_LISTINGS, FreeListingsService } from './free-listings.service.js';
import { ListingBody } from './listing-body.js';
import type { ListingFile } from './listing-files.js';
import { ListingHelpService } from './listing-help.service.js';
import { LISTING_STATES, type ListingState } from './listing-life.js';
import { type Daily, PER_DAY, PerDayService } from './per-day.service.js';
import { VIDEO_MINUTES, VideoMinutesService } from './video-minutes.service.js';

interface ListingNumbersSet {
  /** Free listings of one customer, and the minutes of a video. */
  free: number;
  videoMinutes: number;
  /** Properties and enquiries of one member in one day. */
  perDay: Record<Daily, number>;
}
interface ListingSettings extends ListingNumbersSet {
  defaults: ListingNumbersSet;
}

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

  /** Up, and somebody says that something is wrong with it. */
  @IsOptional()
  @IsIn(['1'])
  reported?: '1';

  /** The properties of the test accounts ("Switch panel"). */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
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
class HideBody extends ReasonBody {
  @IsUUID(undefined, { each: true })
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  ids!: string[];
}
class AnswersBody extends OmitType(ListingBody, ['step', 'purpose', 'whose', 'ownerName', 'ownerPhone']) {}
class CorrectBody extends ReasonBody {
  @ValidateNested()
  @Type(() => AnswersBody)
  answers!: AnswersBody;

  /** The photos that stay, in their order; left out = nothing about the photos. */
  @IsOptional()
  @IsUUID(undefined, { each: true })
  @ArrayMaxSize(FILE_RULES.PHOTO.most)
  photos?: string[];
}
class PhotoQuery extends ReasonBody {
  @IsIn(['PHOTO', 'VIDEO'])
  kind!: 'PHOTO' | 'VIDEO';
}
class OwnerBody extends ReasonBody {
  @IsUUID()
  memberId!: string;
}
class FreeBody extends ReasonBody {
  @IsFreeListings()
  free!: number;
}

class PerDayBody extends ReasonBody {
  @IsIn(['listings', 'enquiries'])
  what!: Daily;

  @IsPerDay()
  most!: number;
}

class VideoBody extends ReasonBody {
  @IsVideoMinutes()
  minutes!: number;
}

/** Super Admin: the approval queue and all properties (P1 Listing), and how many a customer has for free (P5; Phase 3.4). Staff: each step by its own right (P7; Phase 9.7). */
@ApiTags('admin')
@Controller('admin/listings')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminListingsController {
  constructor(
    private readonly listings: AdminListingsService,
    private readonly help: ListingHelpService,
    private readonly free: FreeListingsService,
    private readonly video: VideoMinutesService,
    private readonly perDay: PerDayService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  @OrStaffWith('listings.approve', 'listings.edit', 'listings.status', 'listings.check')
  list(@CurrentMember() admin: AuthMember, @Query() query: AdminListingsQuery): Promise<ListPage<AdminListingLine>> {
    return this.listings.list(admin, query);
  }

  @Get('numbers')
  @OrStaffWith('listings.approve', 'listings.edit', 'listings.status', 'listings.check')
  numbers(@CurrentMember() admin: AuthMember, @Query() { purpose }: PurposeQuery): Promise<ListingNumbers> {
    return this.listings.numbers(admin, purpose);
  }

  @Get('settings')
  async settings(): Promise<ListingSettings> {
    const [free, videoMinutes, listings, enquiries] = await Promise.all([this.free.current(), this.video.current(), this.perDay.most('listings'), this.perDay.most('enquiries')]);
    return { free, videoMinutes, perDay: { listings, enquiries }, defaults: { free: FREE_LISTINGS, videoMinutes: VIDEO_MINUTES, perDay: PER_DAY } };
  }

  @Post('settings')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { free, reason }: FreeBody): Promise<void> {
    await this.free.change({ userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason }, free);
  }

  @Post('settings/video')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async changeVideo(@CurrentMember() admin: AuthMember, @Body() { minutes, reason }: VideoBody): Promise<void> {
    await this.video.change({ userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason }, minutes);
  }

  @Post('settings/per-day')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePerDay(@CurrentMember() admin: AuthMember, @Body() { what, most, reason }: PerDayBody): Promise<void> {
    await this.perDay.change(what, { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason }, most);
  }

  /** Several at once (P1 "Bulk actions"). */
  @Post('together/hide')
  @OrStaffWith('listings.status')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  hideMany(@CurrentMember() admin: AuthMember, @Body() { ids, reason }: HideBody): Promise<Decided> {
    return this.help.hideMany(admin, [...new Set(ids)], reason);
  }

  @Post('together')
  @OrStaffWith('listings.approve')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  together(@CurrentMember() admin: AuthMember, @Body() { ids, action, reason }: TogetherBody): Promise<Decided> {
    return this.listings.decide(admin, [...new Set(ids)], action, action === 'reject' ? (reason ?? null) : null);
  }

  @Get(':id')
  @OrStaffWith('listings.approve', 'listings.edit', 'listings.status', 'listings.check')
  one(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<AdminListingFull> {
    return this.listings.one(admin, id);
  }

  @Post(':id/approve')
  @OrStaffWith('listings.approve')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.listings.decideOne(admin, id, 'approve', null);
  }

  /** Also takes down one that is Live. The owner reads the reason. */
  @Post(':id/reject')
  @OrStaffWith('listings.approve')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.listings.decideOne(admin, id, 'reject', body.reason);
  }

  /** Members said that something is wrong with it: looked at, it stays up. */
  @Post(':id/reports-done')
  @OrStaffWith('listings.check', 'complaints.work')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async reportsDone(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.listings.reportsDone(admin, id);
  }

  @Post(':id/owner')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async owner(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: OwnerBody): Promise<void> {
    await this.listings.giveTo(admin, id, body.memberId, body.reason);
  }

  /** Price, area, kind, photos ...: put right, and it stays where it is. */
  @Post(':id/correct')
  @OrStaffWith('listings.edit')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async correct(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { answers, photos, reason }: CorrectBody): Promise<void> {
    await this.help.correct(by, id, answers, photos, reason);
  }

  /** The request body is the photo or the video itself. */
  @Post(':id/files')
  @OrStaffWith('listings.edit')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  addPhoto(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() { kind, reason }: PhotoQuery, @Req() req: IncomingMessage): Promise<ListingFile> {
    return this.help.addPhoto(by, id, kind, req, reason);
  }

  @Post(':id/sold')
  @OrStaffWith('listings.status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async sold(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.help.sold(by, id, reason);
  }

  @Post(':id/renew')
  @OrStaffWith('listings.status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async renew(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.help.renew(by, id, reason);
  }

  @Post(':id/end')
  @OrStaffWith('listings.status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async end(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.help.end(by, id, reason);
  }

  @Post(':id/hide')
  @OrStaffWith('listings.status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async hide(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.help.hide(by, id, reason);
  }

  @Post(':id/show')
  @OrStaffWith('listings.status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async show(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.help.show(by, id, reason);
  }

  /** Super Admin only, and each with the authenticator code: away for 30 days, back again, for good (Phase 10.7). */
  @Post(':id/delete')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async takeAway(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.listings.takeAway(admin, id, reason);
  }

  @Post(':id/bring-back')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async bringBack(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.listings.bringBack(admin, id, reason);
  }

  @Post(':id/forget')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async forget(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.listings.forget(admin, id, reason);
  }
}
