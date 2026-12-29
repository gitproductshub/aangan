import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type CheckNumbers, type DoubleLine, ListingChecksService, type PoorPhotos } from './listing-checks.service.js';

class DoublesQuery extends ListQuery {
  /** Only the pairs of this property. */
  @IsOptional()
  @IsUUID()
  of?: string;
}
class PickBody extends ReasonBody {
  /** The one that is taken down; for "join" the one that stays. */
  @IsUUID()
  listingId!: string;
}

/** Properties that look like one, and photos that are not good enough (P1, P7 "Listing"; Phase 9.8): staff with the right, and Super Admin. */
@ApiTags('admin')
@Controller('admin/checks')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('listings.check')
export class ListingChecksController {
  constructor(private readonly checks: ListingChecksService) {}

  @Get('numbers')
  numbers(@CurrentMember() by: AuthMember): Promise<CheckNumbers> {
    return this.checks.numbers(by);
  }

  @Get('doubles')
  doubles(@CurrentMember() by: AuthMember, @Query() { of, ...page }: DoublesQuery): Promise<ListPage<DoubleLine>> {
    return this.checks.doubles(by, page, of);
  }

  @Post('doubles/:id/different')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async different(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.checks.different(by, id);
  }

  @Post('doubles/:id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { listingId, reason }: PickBody): Promise<void> {
    await this.checks.remove(by, id, listingId, reason);
  }

  @Post('doubles/:id/join')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  join(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { listingId, reason }: PickBody): Promise<{ photos: number }> {
    return this.checks.join(by, id, listingId, reason);
  }

  @Get('photos')
  photos(@CurrentMember() by: AuthMember, @Query() page: ListQuery): Promise<ListPage<PoorPhotos>> {
    return this.checks.photos(by, page);
  }

  @Post('photos/:id/fine')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async fine(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.checks.fine(by, id);
  }

  @Post('photos/:id/files/:file/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeFile(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('file', ParseUUIDPipe) file: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.checks.removeFile(by, id, file, reason);
  }
}
