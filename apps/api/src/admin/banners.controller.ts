import type { IncomingMessage } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BANNER_KINDS, type BannerKind, isBannerLink, isBannerText, LIMITS } from '@aangan/validation';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsUUID, ValidateBy } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, OrNull, Trim } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type BannerInput, type BannerView, BannersService } from './banners.service.js';

const IsLine = (most: number) => ValidateBy({ name: 'bannerText', validator: { validate: (v) => isBannerText(v, most), defaultMessage: () => 'text' } });
class BannerBody implements BannerInput {
  @IsIn(BANNER_KINDS)
  kind!: BannerKind;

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
  by!: string | null;

  @OrNull()
  @CleanText()
  @IsLine(LIMITS.bannerSmall)
  place!: string | null;

  @OrNull()
  @CleanText()
  @IsLine(LIMITS.bannerSmall)
  price!: string | null;

  @Trim()
  @ValidateBy({ name: 'bannerLink', validator: { validate: isBannerLink, defaultMessage: () => 'link' } })
  link!: string;
}
class OrderBody {
  @IsArray()
  @ArrayMaxSize(LIMITS.banners)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ids!: string[];
}
class BannerResponse implements BannerView {
  id!: string;
  kind!: BannerKind;
  title!: string;
  line!: string | null;
  by!: string | null;
  place!: string | null;
  price!: string | null;
  link!: string;
  photo!: string | null;
  shown!: boolean;
}
class BannersResponse {
  items!: BannerResponse[];
}

/** Super Admin > Banner: the ads on top of the public Home (owner, 28/12/2026; Phase 7.11). */
@ApiTags('admin')
@Controller('admin/banners')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class BannersController {
  constructor(private readonly banners: BannersService) {}

  @Get()
  @ApiOkResponse({ type: BannersResponse })
  async list(@CurrentMember() admin: AuthMember): Promise<{ items: BannerView[] }> {
    return { items: await this.banners.list(admin) };
  }

  @Post()
  @Idempotent()
  add(@CurrentMember() admin: AuthMember, @Body() body: BannerBody): Promise<{ id: string }> {
    return this.banners.add(admin, body);
  }

  /** All ids in their new order. */
  @Post('order')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async order(@CurrentMember() admin: AuthMember, @Body() body: OrderBody): Promise<void> {
    await this.banners.order(admin, body.ids);
  }

  @Post(':id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: BannerBody): Promise<void> {
    await this.banners.change(admin, id, body);
  }

  /** The request body is the picture itself. */
  @Post(':id/photo')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.NO_CONTENT)
  async photo(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Req() req: IncomingMessage): Promise<void> {
    await this.banners.photo(admin, id, req);
  }

  @Post(':id/on')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async on(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.banners.show(admin, id, true);
  }

  @Post(':id/off')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async off(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.banners.show(admin, id, false);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.banners.remove(admin, id);
  }

  @Post(':id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.banners.restore(admin, id);
  }
}
