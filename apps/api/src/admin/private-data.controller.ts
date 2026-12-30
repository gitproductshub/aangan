import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsUUID } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { ReasonBody } from './members.controller.js';
import { MOST_CHOSEN, type PrivateData, PrivateDataService, type PrivateLook } from './private-data.service.js';

class ChoiceBody extends ReasonBody {
  @IsBoolean()
  on!: boolean;

  /** Every broker, also those who come later. */
  @IsBoolean()
  all!: boolean;

  @IsArray()
  @ArrayMaxSize(MOST_CHOSEN)
  @IsUUID(undefined, { each: true })
  ids!: string[];
}

/** Aangan control > "Broker private data" (V3-10; Phase 10.8). Only Super Admin: no right of the staff leads here. The look itself: `admin/members/:id/look`. */
@ApiTags('admin')
@Controller('admin/private-data')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class PrivateDataController {
  constructor(private readonly data: PrivateDataService) {}

  @Get()
  view(@CurrentMember() admin: AuthMember): Promise<PrivateData> {
    return this.data.view(admin);
  }

  @Get('looks')
  looks(@CurrentMember() admin: AuthMember, @Query() page: ListQuery): Promise<ListPage<PrivateLook>> {
    return this.data.looks(admin, page);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { reason, ...choice }: ChoiceBody): Promise<void> {
    await this.data.change(admin, choice, reason);
  }
}
