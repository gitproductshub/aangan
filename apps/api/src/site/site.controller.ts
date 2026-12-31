import type { ServerResponse } from 'node:http';
import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiTags, OmitType } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { EVENT_KINDS, type EventKind, type FeatureLook, PROJECT_TYPES, type ProjectType, type SiteFeatureKey } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, IsFullName, IsIndianMobile, IsSiteMessage, Trim } from '../common/validators.js';
import type { CompanyCard } from '../builder/company-cards.js';
import type { EventFull, EventLine } from '../events/event-view.js';
import { SiteEventsService } from '../events/site-events.service.js';
import { Feature } from '../features/feature.decorator.js';
import { FeaturesService } from '../features/features.service.js';
import { FindQuery, readFind } from '../listings/find-query.js';
import { InsteadQuery, mapAnswer } from '../map/map.controller.js';
import { MapService } from '../map/map.service.js';
import { marketOf } from '../listings/properties.service.js';
import type { ProjectFileView } from '../projects/project-view.js';
import type { MapLook } from '../map/map.types.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import { type SiteBuilderPage, SiteBuildersService } from './site-builders.service.js';
import { type SiteBroker, type SiteBrokerPage, SiteBrokersService } from './site-brokers.service.js';
import { SiteMessagesService } from './site-messages.service.js';
import { type SiteProject, type SiteProjectLine, SiteProjectsService } from './site-projects.service.js';
import { type SiteFound, type SiteHome, type SiteMap, type SitePage, type SitePlace, type SiteProperty, SiteService } from './site.service.js';
import { type HomeSetup, type NearServices, type SiteVendorPage, type SiteVendors, SiteVendorsService, type VendorFilter } from './site-vendors.service.js';
import type { Changed } from '../texts/changed.js';
import { ChangedTexts } from '../texts/changed-texts.service.js';
import { type SiteRequest, SiteWho } from './site-who.js';

/** Always 20 on a page (V5-35), so nobody can ask for more. */
class SiteFindQuery extends OmitType(FindQuery, ['limit']) {}
class SiteMapQuery extends OmitType(FindQuery, ['limit', 'cursor', 'back', 'skip', 'end']) {}
class SiteListQuery extends OmitType(ListQuery, ['limit']) {}
class SiteProjectsQuery extends SiteListQuery {
  @IsOptional()
  @IsIn(PROJECT_TYPES)
  type?: ProjectType;
}
class SiteEventsQuery extends SiteListQuery {
  @IsOptional()
  @IsIn(EVENT_KINDS)
  kind?: EventKind;
}
class SiteVendorsQuery extends SiteListQuery implements VendorFilter {
  @IsOptional()
  @IsUUID()
  category?: string;

  @IsOptional()
  @IsUUID()
  city?: string;
}
class HomeSetupQuery {
  @IsOptional()
  @IsUUID()
  city?: string;
}
class OfCity {
  @IsOptional()
  @IsUUID()
  of?: string;
}
class MessageBody {
  @CleanText()
  @IsFullName()
  name!: string;

  /** The 10 digits. */
  @IsIndianMobile()
  phone!: string;

  @Trim()
  @IsSiteMessage()
  text!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;

  /** From an error screen: the number that stood there. */
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{4,40}$/)
  errorCode?: string;
}

/** The public website (Part 4). Open to everybody: every answer has its own list of fields, without a word about who the owner is. */
@ApiTags('site')
@Controller('site')
export class SiteController {
  constructor(
    private readonly site: SiteService,
    private readonly who: SiteWho,
    private readonly messages: SiteMessagesService,
    private readonly map: MapService,
    private readonly brokers: SiteBrokersService,
    private readonly builders: SiteBuildersService,
    private readonly projects: SiteProjectsService,
    private readonly vendors: SiteVendorsService,
    private readonly events: SiteEventsService,
    private readonly features: FeaturesService,
    private readonly texts: ChangedTexts,
  ) {}

  /** The words of the website and the panels that are other ones now (Phase 10.11), by their key. */
  @Get('texts')
  @Header('Cache-Control', 'no-cache')
  words(): Promise<Changed> {
    return this.texts.current('APP');
  }

  /** The pages Super Admin switched off (Phase 10.5), and what stands there instead. */
  @Get('off')
  @Header('Cache-Control', 'private, no-store')
  off(): Partial<Record<SiteFeatureKey, FeatureLook>> {
    return this.features.siteOff();
  }

  @Get('home')
  @Header('Cache-Control', 'private, no-store')
  async home(@Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteHome> {
    return this.site.home(await this.who.of(req, res), { projects: !!this.features.siteLook('siteProjects'), events: !!this.features.siteLook('siteEvents') });
  }

  /** Search and list (Phase 4.2). */
  @Get('properties')
  @RateLimit('search')
  @Header('Cache-Control', 'private, no-store')
  async properties(@Query() query: SiteFindQuery, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteFound> {
    const { filter, page } = readFind(query);
    return this.site.find(await this.who.of(req, res), filter, page);
  }

  /** For the sitemap (Phase 4.6): the ids of the open pages, nothing else about them. */
  @Get('pages')
  @Header('Cache-Control', 'public, max-age=300')
  async pages(): Promise<(SitePage & { of: 'property' | 'projects' | 'events' })[]> {
    const [properties, projects, events] = [await this.site.pages({ kind: 'visitor' }), this.features.siteLook('siteProjects') ? [] : await this.projects.pages({ kind: 'visitor' }), this.features.siteLook('siteEvents') ? [] : await this.events.pages()];
    return [...events.map((e) => ({ ...e, of: 'events' as const })), ...projects.map((p) => ({ ...p, of: 'projects' as const })), ...properties.map((p) => ({ ...p, of: 'property' as const }))];
  }

  /** The page of one property (Phase 4.4). */
  @Get('properties/:id')
  @Header('Cache-Control', 'private, no-store')
  async one(@Param('id', ParseUUIDPipe) id: string, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteProperty> {
    return this.site.one(await this.who.of(req, res), id);
  }

  /** Its photo for WhatsApp and others, when somebody sends the link around: only of real, open properties. */
  @Get('properties/:id/photo')
  async photo(@Param('id', ParseUUIDPipe) id: string, @Res() res: ServerResponse): Promise<void> {
    sendPhoto(res, await this.site.preview({ kind: 'visitor' }, id));
  }

  /** Map view (Phase 4.3): what the same search finds, each in its circle of about 500 m. */
  @Get('map')
  @Feature('siteMap')
  @RateLimit('search')
  @Header('Cache-Control', 'private, no-store')
  async onMap(@Query() query: SiteMapQuery, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteMap> {
    return this.site.onMap(await this.who.of(req, res), readFind(query).filter);
  }

  /** Which company draws the map (Super Admin's switch), as in the panels. */
  @Get('map-look')
  @Header('Cache-Control', 'private, no-store')
  look(@Query() { provider }: InsteadQuery): Promise<MapLook> {
    return mapAnswer(this.map.look(provider));
  }

  /** The cities; `of`: the areas of one. Nothing in it depends on who asks. */
  @Get('places')
  @Header('Cache-Control', 'public, max-age=300')
  places(@Query() { of }: OfCity): Promise<SitePlace[]> {
    return this.site.places({ kind: 'visitor' }, of);
  }

  /** Directory > Brokers (Phase 5.1). */
  @Get('brokers')
  @Feature('siteDirectory')
  @RateLimit('search')
  @Header('Cache-Control', 'private, no-store')
  async brokerList(@Query() query: SiteListQuery, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<ListPage<SiteBroker>> {
    return this.brokers.list(await this.who.of(req, res), query);
  }

  @Get('brokers/:id')
  @Feature('siteDirectory')
  @Header('Cache-Control', 'private, no-store')
  async broker(@Param('id', ParseUUIDPipe) id: string, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteBrokerPage> {
    return this.brokers.one(await this.who.of(req, res), id);
  }

  /** Directory > Builders (Phase 6.1). */
  @Get('builders')
  @Feature('siteDirectory')
  @RateLimit('search')
  @Header('Cache-Control', 'private, no-store')
  async builderList(@Query() query: SiteListQuery, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<ListPage<CompanyCard>> {
    return this.builders.list(await this.who.of(req, res), query);
  }

  @Get('builders/:id')
  @Feature('siteDirectory')
  @Header('Cache-Control', 'private, no-store')
  async builder(@Param('id', ParseUUIDPipe) id: string, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteBuilderPage> {
    return this.builders.one(await this.who.of(req, res), id);
  }

  /** Directory > Vendors: category and city (Phase 8.1). */
  @Get('vendors')
  @Feature('siteDirectory')
  @RateLimit('search')
  @Header('Cache-Control', 'private, no-store')
  async vendorList(@Query() { category, city, ...page }: SiteVendorsQuery, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteVendors> {
    return this.vendors.list(await this.who.of(req, res), page, { category, city });
  }

  @Get('vendors/:id')
  @Feature('siteDirectory')
  @Header('Cache-Control', 'private, no-store')
  async vendor(@Param('id', ParseUUIDPipe) id: string, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteVendorPage> {
    return this.vendors.one(await this.who.of(req, res), id);
  }

  /** "Aapki najdiki service" on the page of a property (Phase 8.6). */
  @Get('properties/:id/services')
  @Header('Cache-Control', 'private, no-store')
  async services(@Param('id', ParseUUIDPipe) id: string, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<NearServices> {
    return this.vendors.near(await this.who.of(req, res), id);
  }

  /** The Home Setup Package (Phase 8.6): the shops to choose from; asking them needs the login (POST enquiries/home-setup). */
  @Get('home-setup')
  @Feature('siteHomeSetup')
  @Header('Cache-Control', 'private, no-store')
  async homeSetup(@Query() { city }: HomeSetupQuery, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<HomeSetup> {
    return this.vendors.setup(await this.who.of(req, res), city);
  }

  /** Township and plotting: the projects of developers (Phase 7.4). */
  @Get('projects')
  @Feature('siteProjects')
  @RateLimit('search')
  @Header('Cache-Control', 'private, no-store')
  async projectList(@Query() { type, ...query }: SiteProjectsQuery, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<ListPage<SiteProjectLine>> {
    return this.projects.list(await this.who.of(req, res), query, type);
  }

  /** The page of one project (Phase 6.3). */
  @Get('projects/:id')
  @Feature('siteProjects')
  @Header('Cache-Control', 'private, no-store')
  async project(@Param('id', ParseUUIDPipe) id: string, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteProject> {
    return this.projects.one(await this.who.of(req, res), id);
  }

  @Get('projects/:id/photo')
  @Feature('siteProjects')
  async projectPhoto(@Param('id', ParseUUIDPipe) id: string, @Res() res: ServerResponse): Promise<void> {
    sendPhoto(res, await this.projects.preview({ kind: 'visitor' }, id));
  }

  /** Offers for a festival, expos and seminars (P1 "Events / Expo aur seminar ki list"; Phase 10.13). */
  @Get('events')
  @Feature('siteEvents')
  @RateLimit('search')
  @Header('Cache-Control', 'private, no-store')
  eventList(@Query() { kind, ...query }: SiteEventsQuery): Promise<ListPage<EventLine>> {
    return this.events.list(query, kind);
  }

  @Get('events/:id')
  @Feature('siteEvents')
  @Header('Cache-Control', 'private, no-store')
  event(@Param('id', ParseUUIDPipe) id: string): Promise<EventFull> {
    return this.events.one(id);
  }

  @Get('events/:id/photo')
  @Feature('siteEvents')
  async eventPhoto(@Param('id', ParseUUIDPipe) id: string, @Res() res: ServerResponse): Promise<void> {
    sendPhoto(res, await this.events.preview(id));
  }

  /** Its brochures: only for who is logged in, as a phone number is. */
  @Get('projects/:id/brochures')
  @UseGuards(SessionGuard)
  brochures(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectFileView[]> {
    return this.projects.brochures(member.test ? marketOf(member) : { kind: 'visitor' }, id);
  }

  /** "Contact us": captcha, 3 a day from one number. */
  @Post('message')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('otpSend')
  async message(@Body() { name, phone, text, captchaToken, errorCode }: MessageBody): Promise<void> {
    await this.messages.send(name, phone, text, captchaToken, errorCode);
  }
}

function sendPhoto(res: ServerResponse, picture: Buffer): void {
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Content-Length', picture.length);
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.end(picture);
}
