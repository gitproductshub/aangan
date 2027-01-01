import type { IncomingMessage } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { EVENT_KINDS, type EventKind, isBannerLink, isBannerText, isEventTime, isHelpText, LIMITS, PLAN_ROLES } from '@aangan/validation';
import { IsIn, IsISO8601, IsUUID, ValidateBy, type ValidationArguments } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanLines, CleanText, OrNull, Trim } from '../common/validators.js';
import { PanelPart } from '../features/feature.decorator.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type AdLink, type AdOf, type BannerAsk, type EventAsk, type MyPlaces, MyPlacesService } from './my-places.service.js';

/** As they stand in the address. */
export const AD_OF = { banners: 'banners', events: 'events' } as const;
export const adOf = (of: keyof typeof AD_OF): AdOf => (of === 'banners' ? 'BANNER' : 'EVENT');

const IsLine = (most: number) => ValidateBy({ name: 'adText', validator: { validate: (v) => isBannerText(v, most), defaultMessage: () => 'text' } });
const IsLink = () => ValidateBy({ name: 'adLink', validator: { validate: isBannerLink, defaultMessage: () => 'link' } });
class BannerBody implements BannerAsk {
  @CleanText()
  @IsLine(LIMITS.bannerTitle)
  title!: string;

  @OrNull()
  @CleanText()
  @IsLine(LIMITS.bannerLine)
  line!: string | null;

  @OrNull()
  @CleanText()
  @IsLine(LIMITS.bannerSmall)
  place!: string | null;

  @OrNull()
  @CleanText()
  @IsLine(LIMITS.bannerSmall)
  price!: string | null;

  @Trim()
  @IsLink()
  link!: string;
}
class EventBody implements EventAsk {
  @IsIn(EVENT_KINDS)
  kind!: EventKind;

  @CleanText()
  @IsLine(LIMITS.eventTitle)
  title!: string;

  @CleanLines()
  @ValidateBy({ name: 'adAbout', validator: { validate: (v) => isHelpText(v, LIMITS.eventAbout), defaultMessage: () => 'text' } })
  about!: string;

  @OrNull()
  @IsUUID()
  cityId!: string | null;

  @OrNull()
  @CleanText()
  @IsLine(LIMITS.eventPlace)
  place!: string | null;

  @IsISO8601()
  startsAt!: string;

  /** After the start, and not over yet: nobody pays for yesterday. */
  @IsISO8601()
  @ValidateBy({ name: 'adTime', validator: { validate: (v, a?: ValidationArguments) => isEventTime((a?.object as EventBody).startsAt, v as string) && Date.parse(v as string) > Date.now(), defaultMessage: () => 'time' } })
  endsAt!: string;

  @OrNull()
  @Trim()
  @IsLink()
  link!: string | null;
}

/** "Promote" (P2 "Project advertisement", P4 "Top 2 Featured", P6 "Paid listing"; Phase 11.9): the member himself, in a builder's company only the owner. */
@ApiTags('places')
@Controller('my-places')
@UseGuards(SessionGuard, RolesGuard)
@Roles(...PLAN_ROLES)
@PanelPart()
export class MyPlacesController {
  constructor(private readonly places: MyPlacesService) {}

  @Get()
  all(@CurrentMember() member: AuthMember): Promise<MyPlaces> {
    return this.places.all(member);
  }
  /** Where a tap on his ad can lead. */
  @Get('links')
  async links(@CurrentMember() member: AuthMember): Promise<{ items: AdLink[] }> {
    return { items: await this.places.links(member) };
  }

  @Post('banners')
  @Idempotent()
  askBanner(@CurrentMember() member: AuthMember, @Body() body: BannerBody): Promise<{ id: string }> {
    return this.places.askBanner(member, body);
  }
  @Post('events')
  @Idempotent()
  askEvent(@CurrentMember() member: AuthMember, @Body() body: EventBody): Promise<{ id: string }> {
    return this.places.askEvent(member, body);
  }
  @Post('banners/:id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  changeBanner(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: BannerBody): Promise<void> {
    return this.places.changeBanner(member, id, body);
  }
  @Post('events/:id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  changeEvent(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: EventBody): Promise<void> {
    return this.places.changeEvent(member, id, body);
  }

  /** The request body is the picture itself. */
  @Post(':of/:id/photo')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.NO_CONTENT)
  photo(@CurrentMember() member: AuthMember, @Param('of', new ParseEnumPipe(AD_OF)) of: keyof typeof AD_OF, @Param('id', ParseUUIDPipe) id: string, @Req() req: IncomingMessage): Promise<void> {
    return this.places.photo(member, adOf(of), id, req);
  }
  @Post(':of/:id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentMember() member: AuthMember, @Param('of', new ParseEnumPipe(AD_OF)) of: keyof typeof AD_OF, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.places.remove(member, adOf(of), id);
  }
  @Post(':of/:id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  restore(@CurrentMember() member: AuthMember, @Param('of', new ParseEnumPipe(AD_OF)) of: keyof typeof AD_OF, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.places.restore(member, adOf(of), id);
  }
}
