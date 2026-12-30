import type { IncomingMessage, ServerResponse } from 'node:http';
import { Body, Controller, Get, Header, HttpCode, HttpException, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsDefined, IsHexColor, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';
import { type Brand, BRAND_PICTURES, type BrandPicture, type InThree, LIMITS, type Social } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsAanganEmail, OrNull, Trim } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { BrandAdminService, type BrandVersionView, type BrandView } from './brand-admin.service.js';
import { BRAND_FILES, type BrandFile, BrandService, type PublicBrand } from './brand.service.js';

const YEAR_S = 31_536_000;
/** What everybody sees of it, and its pictures (Phase 10.12). */
@ApiTags('site')
@Controller('site/brand')
export class BrandController {
  constructor(private readonly brand: BrandService) {}

  @Get()
  @Header('Cache-Control', 'no-cache')
  now(): Promise<PublicBrand> {
    return this.brand.forEverybody();
  }

  /** `v` in the address is the version, and a version never changes: a phone may keep the picture. */
  @Get(':file')
  // Next to the page, not a request of the account.
  @SkipThrottle({ account: true })
  async file(@Param('file', new ParseEnumPipe(Object.fromEntries(BRAND_FILES.map((f) => [f, f])))) name: BrandFile, @Query('v', new ParseUUIDPipe({ optional: true })) version: string | undefined, @Res() res: ServerResponse): Promise<void> {
    const picture = await this.brand.file(name, version);
    if (!picture) throw new HttpException({ statusCode: HttpStatus.NOT_FOUND, code: 'NOT_FOUND' }, HttpStatus.NOT_FOUND);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', picture.length);
    res.setHeader('Cache-Control', version ? `public, max-age=${YEAR_S}, immutable` : 'no-cache');
    res.end(picture);
  }
}

class ThreeBody implements InThree {
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.ownText)
  en!: string;

  @CleanText()
  @IsString()
  @MaxLength(LIMITS.ownText)
  hi!: string;

  @CleanText()
  @IsString()
  @MaxLength(LIMITS.ownText)
  gu!: string;
}
const Words = () => (target: object, key: string) => {
  OrNull()(target, key);
  ValidateNested()(target, key);
  Type(() => ThreeBody)(target, key);
};
const Link = () => (target: object, key: string) => {
  OrNull()(target, key);
  IsString()(target, key);
  MaxLength(LIMITS.ownText)(target, key);
};
class SocialBody implements Record<Social, string | null> {
  @Link()
  facebook!: string | null;

  @Link()
  instagram!: string | null;

  @Link()
  youtube!: string | null;

  @Link()
  x!: string | null;

  @Link()
  linkedin!: string | null;
}
class BrandBody implements Brand {
  @Words()
  name!: ThreeBody | null;

  @Words()
  tagline!: ThreeBody | null;

  @OrNull()
  @IsUUID()
  logo!: string | null;

  @OrNull()
  @IsUUID()
  logoDark!: string | null;

  @OrNull()
  @IsUUID()
  icon!: string | null;

  @OrNull()
  @IsUUID()
  favicon!: string | null;

  @OrNull()
  @IsHexColor()
  color!: string | null;

  @Words()
  footer!: ThreeBody | null;

  @OrNull()
  @Trim()
  @IsAanganEmail()
  email!: string | null;

  @IsDefined()
  @ValidateNested()
  @Type(() => SocialBody)
  social!: SocialBody;

  @Words()
  title!: ThreeBody | null;

  @Words()
  about!: ThreeBody | null;
}
class PublishBody extends ReasonBody {
  @IsDefined()
  @ValidateNested()
  @Type(() => BrandBody)
  brand!: BrandBody;
}

/** Aangan control > Branding. */
@ApiTags('admin')
@Controller('admin/brand')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class BrandAdminController {
  constructor(private readonly brand: BrandAdminService) {}

  @Get()
  view(): Promise<BrandView> {
    return this.brand.view();
  }

  @Get('versions')
  versions(@CurrentMember() admin: AuthMember, @Query() query: ListQuery): Promise<ListPage<BrandVersionView>> {
    return this.brand.versions(admin, query);
  }

  /** The request body is the picture itself. */
  @Post('pictures/:kind')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  picture(@CurrentMember() admin: AuthMember, @Param('kind', new ParseEnumPipe(Object.fromEntries(BRAND_PICTURES.map((k) => [k, k])))) kind: BrandPicture, @Req() req: IncomingMessage): Promise<{ id: string; link: string }> {
    return this.brand.picture(admin, kind, req);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async publish(@CurrentMember() admin: AuthMember, @Body() { brand, reason }: PublishBody): Promise<void> {
    await this.brand.publish(admin, brand, reason);
  }

  /** The older version is published again; nothing is lost. */
  @Post('versions/:id/back')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async back(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    await this.brand.back(admin, id, reason);
  }
}
