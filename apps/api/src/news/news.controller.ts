import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { NEWS_CHOICES, type NewsChoice } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard, Team } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { type Locale, LOCALES } from '../common/locale.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type NewsLine, type NewsNumbers, NewsService } from './news.service.js';

class NewsQuery extends ListQuery {
  @IsIn(LOCALES)
  locale!: Locale;

  @IsOptional()
  @IsIn(['1'])
  unread?: '1';
}
class DeviceBody {
  @IsString()
  @MaxLength(1000)
  endpoint!: string;

  @IsString()
  @MaxLength(200)
  p256dh!: string;

  @IsString()
  @MaxLength(100)
  auth!: string;

  @IsIn(LOCALES)
  locale!: Locale;
}
class ChoicesBody {
  @IsArray()
  @ArrayMaxSize(NEWS_CHOICES.length)
  @IsIn(NEWS_CHOICES, { each: true })
  off!: NewsChoice[];
}

class ReadBody {
  /** Only what leads to this page: he has it open. Without it: everything. */
  @IsOptional()
  @Matches(/^\/app(\/|$|\?)/)
  @MaxLength(300)
  link?: string;
}

/** The bell of every role: what he was told, his phone, what he does not want to hear. Always only his own. */
@ApiTags('news')
@Controller('news')
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'SUPER_ADMIN', 'STAFF')
@Team('MANAGER', 'SALES', 'OUT')
export class NewsController {
  constructor(private readonly news: NewsService) {}

  @Get()
  list(@CurrentMember() member: AuthMember, @Query() query: NewsQuery): Promise<ListPage<NewsLine>> {
    return this.news.list(member, query, query.locale);
  }

  /** Every screen asks it. */
  @Get('numbers')
  numbers(@CurrentMember() member: AuthMember): Promise<NewsNumbers> {
    return this.news.numbers(member);
  }

  @Get('choices')
  choices(@CurrentMember() member: AuthMember): Promise<{ off: NewsChoice[] }> {
    return this.news.choices(member);
  }

  @Post('choices')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  choose(@CurrentMember() member: AuthMember, @Body() { off }: ChoicesBody): Promise<void> {
    return this.news.choose(member, off);
  }

  @Post('device')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  deviceOn(@CurrentMember() member: AuthMember, @Body() { endpoint, p256dh, auth, locale }: DeviceBody): Promise<void> {
    return this.news.deviceOn(member, { endpoint, p256dh, auth }, locale);
  }

  @Post('device/off')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  deviceOff(@CurrentMember() member: AuthMember): Promise<void> {
    return this.news.deviceOff(member);
  }

  @Post('read')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  read(@CurrentMember() member: AuthMember, @Body() { link }: ReadBody): Promise<void> {
    return this.news.read(member, link);
  }
}
