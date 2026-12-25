import type { ServerResponse } from 'node:http';
import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post, Query, Req, Res } from '@nestjs/common';
import { ApiTags, OmitType } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { CleanText, IsFullName, IsIndianMobile, IsSiteMessage, Trim } from '../common/validators.js';
import { FindQuery, readFind } from '../listings/find-query.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import { SiteMessagesService } from './site-messages.service.js';
import { type SiteFound, type SiteHome, type SitePlace, SiteService } from './site.service.js';
import { type SiteRequest, SiteWho } from './site-who.js';

/** Always 20 on a page (V5-35), so nobody can ask for more. */
class SiteFindQuery extends OmitType(FindQuery, ['limit']) {}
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
}

/** The public website (Part 4). Open to everybody: every answer has its own list of fields, without a word about who the owner is. */
@ApiTags('site')
@Controller('site')
export class SiteController {
  constructor(
    private readonly site: SiteService,
    private readonly who: SiteWho,
    private readonly messages: SiteMessagesService,
  ) {}

  @Get('home')
  @Header('Cache-Control', 'private, no-store')
  async home(@Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteHome> {
    return this.site.home(await this.who.of(req, res));
  }

  /** Search and list (Phase 4.2). */
  @Get('properties')
  @Header('Cache-Control', 'private, no-store')
  async properties(@Query() query: SiteFindQuery, @Req() req: SiteRequest, @Res({ passthrough: true }) res: ServerResponse): Promise<SiteFound> {
    const { filter, page } = readFind(query);
    return this.site.find(await this.who.of(req, res), filter, page);
  }

  /** The cities; `of`: the areas of one. Nothing in it depends on who asks. */
  @Get('places')
  @Header('Cache-Control', 'public, max-age=300')
  places(@Query() { of }: OfCity): Promise<SitePlace[]> {
    return this.site.places({ kind: 'visitor' }, of);
  }

  /** "Contact us": captcha, 3 a day from one number. */
  @Post('message')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('otpSend')
  async message(@Body() { name, phone, text, captchaToken }: MessageBody): Promise<void> {
    await this.messages.send(name, phone, text, captchaToken);
  }
}
