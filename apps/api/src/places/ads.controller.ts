import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional } from 'class-validator';
import { PAID_PLACES, type PaidPlace } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { OrNull } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { AD_TABS, type AdRow, AdsService, type AdTab } from './ads.service.js';
import { AD_OF, adOf } from './my-places.controller.js';
import { type PlacePrices, PlacePricesService } from './place-prices.service.js';

class TestQuery {
  /** Only those of the test accounts. */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}
class AdsQuery extends ListQuery {
  @IsIn(AD_TABS)
  tab!: AdTab;

  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}
class PlaceBody extends ReasonBody {
  @IsIn(PAID_PLACES)
  what!: PaidPlace;

  @IsInt()
  price!: number;

  /** null = an event: until it is over. */
  @OrNull()
  @IsInt()
  days!: number | null;

  @IsBoolean()
  on!: boolean;
}

/** Super Admin > Featured > Advertising (Phase 11.9). */
@ApiTags('admin')
@Controller('admin/ads')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdsController {
  constructor(private readonly ads: AdsService) {}

  @Get()
  list(@CurrentMember() admin: AuthMember, @Query() { tab, test, ...page }: AdsQuery): Promise<ListPage<AdRow>> {
    return this.ads.list(admin, tab, test === '1', page);
  }
  @Get('numbers')
  numbers(@CurrentMember() admin: AuthMember, @Query() { test }: TestQuery): Promise<Record<AdTab, number>> {
    return this.ads.numbers(admin, test === '1');
  }

  @Post(':of/:id/yes')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  yes(@CurrentMember() admin: AuthMember, @Param('of', new ParseEnumPipe(AD_OF)) of: keyof typeof AD_OF, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.ads.yes(admin, adOf(of), id);
  }
  @Post(':of/:id/no')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  no(@CurrentMember() admin: AuthMember, @Param('of', new ParseEnumPipe(AD_OF)) of: keyof typeof AD_OF, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    return this.ads.no(admin, adOf(of), id, reason);
  }
}

/** Super Admin > Plans > Paid places (P1 Plan; Phase 11.9): what each one costs. */
@ApiTags('admin')
@Controller('admin/places')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class PlacePricesController {
  constructor(private readonly prices: PlacePricesService) {}

  @Get()
  all(): Promise<{ places: PlacePrices; defaults: PlacePrices }> {
    return this.prices.all();
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  change(@CurrentMember() admin: AuthMember, @Body() { what, reason, price, days, on }: PlaceBody): Promise<void> {
    return this.prices.change(admin, what, { price, days, on }, reason);
  }
}
