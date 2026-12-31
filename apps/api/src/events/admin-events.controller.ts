import type { IncomingMessage } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { EVENT_KINDS, type EventKind, type InThree, isBannerLink, isBannerText, isEventTime, LIMITS } from '@aangan/validation';
import { Type } from 'class-transformer';
import { IsIn, IsISO8601, IsOptional, IsUUID, ValidateBy, ValidateNested, type ValidationArguments } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, OrNull, Trim } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { threeOf } from '../support-content/three-texts.js';
import { type AdminEvent, AdminEventsService, EVENT_TABS, type EventInput, type EventNumbers, type EventTab } from './admin-events.service.js';

const IsLine = (most: number) => ValidateBy({ name: 'eventText', validator: { validate: (v) => isBannerText(v, most), defaultMessage: () => 'text' } });
const AfterStart = () => ValidateBy({ name: 'eventTime', validator: { validate: (v, a?: ValidationArguments) => isEventTime((a?.object as EventBody).startsAt, v as string), defaultMessage: () => 'time' } });
const Title = threeOf(LIMITS.eventTitle);
const About = threeOf(LIMITS.eventAbout);

class EventsQuery extends ListQuery {
  @IsOptional()
  @IsIn(EVENT_TABS)
  tab?: EventTab;
}
class EventBody implements EventInput {
  @IsIn(EVENT_KINDS)
  kind!: EventKind;

  @ValidateNested()
  @Type(() => Title)
  title!: InThree;

  @ValidateNested()
  @Type(() => About)
  about!: InThree;

  @OrNull()
  @CleanText()
  @IsLine(LIMITS.bannerSmall)
  by!: string | null;

  @OrNull()
  @IsUUID()
  cityId!: string | null;

  @OrNull()
  @CleanText()
  @IsLine(LIMITS.eventPlace)
  place!: string | null;

  @IsISO8601()
  startsAt!: string;

  @IsISO8601()
  @AfterStart()
  endsAt!: string;

  @OrNull()
  @Trim()
  @ValidateBy({ name: 'bannerLink', validator: { validate: isBannerLink, defaultMessage: () => 'link' } })
  link!: string | null;
}

/** Super Admin > Events (Phase 10.13). */
@ApiTags('admin')
@Controller('admin/events')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminEventsController {
  constructor(private readonly events: AdminEventsService) {}

  @Get()
  list(@CurrentMember() admin: AuthMember, @Query() { tab = 'next', ...page }: EventsQuery): Promise<ListPage<AdminEvent>> {
    return this.events.list(admin, tab, page);
  }

  @Get('numbers')
  numbers(@CurrentMember() admin: AuthMember): Promise<EventNumbers> {
    return this.events.numbers(admin);
  }

  @Post()
  @Idempotent()
  add(@CurrentMember() admin: AuthMember, @Body() body: EventBody): Promise<{ id: string }> {
    return this.events.add(admin, body);
  }

  @Post(':id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: EventBody): Promise<void> {
    await this.events.change(admin, id, body);
  }

  /** The request body is the picture itself. */
  @Post(':id/photo')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.NO_CONTENT)
  async photo(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Req() req: IncomingMessage): Promise<void> {
    await this.events.photo(admin, id, req);
  }

  @Post(':id/on')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async on(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.events.show(admin, id, true);
  }

  @Post(':id/off')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async off(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.events.show(admin, id, false);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.events.remove(admin, id);
  }

  @Post(':id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.events.restore(admin, id);
  }
}
