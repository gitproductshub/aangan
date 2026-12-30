import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { LISTING_PURPOSES, type ListingPurpose } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { ForALook } from '../auth/look.service.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { IsRupees } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { ListingBody } from './listing-body.js';
import { LISTING_STATES, type ListingState } from './listing-life.js';
import type { ListingFull, ListingLine } from './listing-view.js';
import { MyListingsService, type Sent } from './my-listings.service.js';
import { MyLiveService, type MySummary } from './my-live.service.js';
import { PublicWords } from '../words/public-words.decorator.js';

class MyListingsQuery extends ListQuery {
  @IsOptional()
  @IsIn(LISTING_STATES)
  status?: ListingState;
}
class StartBody {
  @IsIn(LISTING_PURPOSES)
  purpose!: ListingPurpose;

  @IsUUID()
  typeId!: string;
}

class PriceBody {
  @IsRupees()
  price!: number;

  /** Only on rent; 0 = none. */
  @ValidateIf((body: PriceBody) => body.deposit !== undefined && body.deposit !== 0)
  @IsRupees()
  deposit?: number;
}
class DealBody {
  @IsBoolean()
  on!: boolean;
}

/** A member's own properties (customers, Phase 3.2; brokers, Phase 5.2; developers, only land, Phase 7.8; the other roles in their own Parts). Every route works only on the member's own. */
@ApiTags('my-listings')
@Controller('my-listings')
@Feature('listings')
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER', 'BROKER', 'DEVELOPER')
export class MyListingsController {
  constructor(
    private readonly listings: MyListingsService,
    private readonly live: MyLiveService,
  ) {}

  @Get()
  @ForALook()
  list(@CurrentMember() member: AuthMember, @Query() query: MyListingsQuery): Promise<ListPage<ListingLine>> {
    return this.listings.list(member, query);
  }

  /** The tabs, the free places, and what waits for an answer. */
  @Get('summary')
  @ForALook()
  summary(@CurrentMember() member: AuthMember): Promise<MySummary> {
    return this.live.summary(member);
  }

  @Get(':id')
  @ForALook()
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ListingFull> {
    return this.listings.one(member, id);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  start(@CurrentMember() member: AuthMember, @Body() body: StartBody): Promise<{ id: string }> {
    return this.listings.start(member, body);
  }

  @Post(':id/save')
  @PublicWords()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ListingBody): Promise<void> {
    await this.listings.save(member, id, body);
  }

  @Post(':id/send')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  send(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ status: Sent }> {
    return this.listings.send(member, id);
  }

  @Post(':id/again')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  again(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { price, deposit = 0 }: PriceBody): Promise<{ status: Sent | 'DRAFT' }> {
    return this.listings.again(member, id, { price, deposit });
  }

  @Post(':id/reopen')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async reopen(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.listings.reopen(member, id);
  }

  @Post(':id/copy')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  copy(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ id: string }> {
    return this.listings.copy(member, id);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ undo: boolean }> {
    return this.listings.remove(member, id);
  }

  /** "Undo", for some minutes. */
  @Post(':id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.listings.restore(member, id);
  }

  @Post(':id/available')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async available(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.live.available(member, id);
  }

  @Post(':id/deal')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async deal(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: DealBody): Promise<void> {
    await this.live.deal(member, id, body.on);
  }

  @Post(':id/sold')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async sold(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.live.sold(member, id);
  }

  @Post(':id/price')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async price(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: PriceBody): Promise<void> {
    await this.live.price(member, id, body);
  }

  @Post(':id/renew')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async renew(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.live.renew(member, id);
  }
}
