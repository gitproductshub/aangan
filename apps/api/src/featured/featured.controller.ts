import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { IsDemoDays } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type FeaturedAsked, type FeaturedNumbers, FeaturedService, type FeaturedSpot } from './featured.service.js';

class SpotsQuery extends ListQuery {
  @IsIn(['now', 'over'])
  tab!: 'now' | 'over';
}
class DaysBody extends ReasonBody {
  /** 1 to 365. */
  @IsDemoDays()
  days!: number;
}
/** One of the two ids. */
class AddBody extends DaysBody {
  @IsOptional()
  @IsUUID()
  listingId?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;
}

/** Super Admin > Featured (Phase 10.13). */
@ApiTags('admin')
@Controller('admin/featured')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class FeaturedController {
  constructor(private readonly featured: FeaturedService) {}

  @Get()
  spots(@CurrentMember() admin: AuthMember, @Query() { tab, ...page }: SpotsQuery): Promise<ListPage<FeaturedSpot>> {
    return this.featured.spots(admin, tab, page);
  }

  @Get('numbers')
  numbers(@CurrentMember() admin: AuthMember): Promise<FeaturedNumbers> {
    return this.featured.numbers(admin);
  }

  @Get('asked')
  asked(@CurrentMember() admin: AuthMember, @Query() page: ListQuery): Promise<ListPage<FeaturedAsked>> {
    return this.featured.asked(admin, page);
  }

  @Post()
  @Idempotent()
  add(@CurrentMember() admin: AuthMember, @Body() { listingId, projectId, days, reason }: AddBody): Promise<{ id: string }> {
    return this.featured.add(admin, { listingId, projectId }, days, reason);
  }

  /** The member reads the reason as the answer to his ticket. */
  @Post('asked/:id/yes')
  @Idempotent()
  yes(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { days, reason }: DaysBody): Promise<{ id: string }> {
    return this.featured.yes(admin, id, days, reason);
  }

  @Post('asked/:id/no')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async no(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.featured.no(admin, id, reason);
  }

  @Post(':id/days')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { days, reason }: DaysBody): Promise<void> {
    await this.featured.change(admin, id, days, reason);
  }

  @Post(':id/end')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async end(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.featured.end(admin, id, reason);
  }
}
