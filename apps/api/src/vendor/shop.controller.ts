import type { IncomingMessage } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsUUID, ValidateBy } from 'class-validator';
import { areClosedDays, areShopHours, isOfficeAddress, isPin, isShop, MOST_SHOP_AREAS, MOST_SHOP_CATEGORIES, type Pin } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, OrNull } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import type { ShopStars } from './shop-stars.js';
import { type OwnShop, type ShopInput, type ShopPictures, ShopService } from './shop.service.js';
import { PublicWords } from '../words/public-words.decorator.js';

class ShopBody implements ShopInput {
  @CleanText()
  @ValidateBy({ name: 'name', validator: { validate: (v) => typeof v === 'string' && isShop(v), defaultMessage: () => 'name' } })
  name!: string;

  @OrNull()
  @CleanText()
  @ValidateBy({ name: 'address', validator: { validate: isOfficeAddress, defaultMessage: () => 'address' } })
  address!: string | null;

  @ValidateBy({ name: 'hours', validator: { validate: (v, of) => areShopHours(v, (of?.object as ShopBody).closesAt), defaultMessage: () => 'hours' } })
  opensAt!: number | null;

  @OrNull()
  @IsInt()
  closesAt!: number | null;

  @ValidateBy({ name: 'closedDays', validator: { validate: areClosedDays, defaultMessage: () => 'closedDays' } })
  closedDays!: number[];

  /** Not sent = it stays as it is. */
  @IsOptional()
  @ValidateBy({ name: 'pin', validator: { validate: isPin, defaultMessage: () => 'pin' } })
  pin?: Pin | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MOST_SHOP_CATEGORIES)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  categoryIds!: string[];

  @IsArray()
  @ArrayMaxSize(MOST_SHOP_AREAS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  areaIds!: string[];
}

/** What everybody sees of a vendor, changed by himself (P6; Phase 8.1). Every route works only on the logged-in vendor. */
@ApiTags('vendor')
@Controller('vendor/shop')
@Feature('profile')
@UseGuards(SessionGuard, RolesGuard)
@Roles('VENDOR')
export class ShopController {
  constructor(private readonly shop: ShopService) {}

  @Get()
  @ForALook()
  read(@CurrentMember() member: AuthMember): Promise<OwnShop> {
    return this.shop.read(member);
  }

  @Post()
  @PublicWords()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(@CurrentMember() member: AuthMember, @Body() body: ShopBody): Promise<void> {
    await this.shop.save(member, { ...body, address: body.address || null });
  }

  /** "Verified" (P6; Phase 8.4): Super Admin looks at it. */
  @Post('badge')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('otpVerify')
  async askBadge(@CurrentMember() member: AuthMember): Promise<void> {
    await this.shop.askBadge(member);
  }

  @Post('badge/take-back')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async takeBadgeBack(@CurrentMember() member: AuthMember): Promise<void> {
    await this.shop.takeBadgeBack(member);
  }

  /** Stars and ready words of his customers, all together (P6). */
  @Get('stars')
  @Feature('ratings')
  @ForALook()
  stars(@CurrentMember() member: AuthMember): Promise<ShopStars> {
    return this.shop.stars(member);
  }

  /** The request body is the picture itself. */
  @Post('photo')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  photo(@CurrentMember() member: AuthMember, @Req() req: IncomingMessage): Promise<ShopPictures> {
    return this.shop.photo(member, req);
  }

  @Post('photo/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePhoto(@CurrentMember() member: AuthMember): Promise<void> {
    await this.shop.removePhoto(member);
  }
}
