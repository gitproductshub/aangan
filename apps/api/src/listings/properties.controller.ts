import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { FindQuery, readFind } from './find-query.js';
import type { OpenLine } from './open-view.js';
import { type OpenPage, PropertiesService } from './properties.service.js';

class SaveBody {
  @IsBoolean()
  on!: boolean;
}

/** The open properties of everybody (P5 Kharidna, Rent; Phase 3.6: customers; the other roles in their own Parts). */
@ApiTags('properties')
@Controller('properties')
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER')
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  find(@CurrentMember() member: AuthMember, @Query() query: FindQuery): Promise<ListPage<OpenLine>> {
    const { filter, page } = readFind(query);
    return this.properties.find(member, filter, page);
  }

  @Get('saved')
  saved(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<OpenLine>> {
    return this.properties.own(member, 'saved', page);
  }

  @Get('seen')
  seen(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<OpenLine>> {
    return this.properties.own(member, 'seen', page);
  }

  @Get(':id')
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<OpenPage> {
    return this.properties.one(member, id);
  }

  @Post(':id/save')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { on }: SaveBody): Promise<void> {
    await this.properties.save(member, id, on);
  }

  @Post(':id/seen')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async see(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.properties.see(member, id);
  }
}
