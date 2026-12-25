import type { ServerResponse } from 'node:http';
import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CleanText, IsFullName, IsIndianMobile, IsSiteMessage, Trim } from '../common/validators.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import { SiteMessagesService } from './site-messages.service.js';
import { type SiteHome, SiteService } from './site.service.js';
import { type SiteRequest, SiteWho } from './site-who.js';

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

  /** "Contact us": captcha, 3 a day from one number. */
  @Post('message')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('otpSend')
  async message(@Body() { name, phone, text, captchaToken }: MessageBody): Promise<void> {
    await this.messages.send(name, phone, text, captchaToken);
  }
}
