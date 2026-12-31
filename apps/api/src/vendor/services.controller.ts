import type { IncomingMessage } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsIn, IsUUID, ValidateBy } from 'class-validator';
import { isRate, isServiceAbout, isShop, RATE_UNITS, type RateUnit, SHOP_FILE_KINDS, SHOP_FILES, type ShopFileKind } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, OrNull } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type ServiceInput, ServicesService } from './services.service.js';
import { ShopFilesService } from './shop-files.service.js';
import type { ServiceView, ShopFileView } from './shop-work.js';
import { PublicWords } from '../words/public-words.decorator.js';

class ServiceBody implements ServiceInput {
  @CleanText()
  @ValidateBy({ name: 'name', validator: { validate: (v) => typeof v === 'string' && isShop(v), defaultMessage: () => 'name' } })
  name!: string;

  @OrNull()
  @CleanText()
  @ValidateBy({ name: 'about', validator: { validate: isServiceAbout, defaultMessage: () => 'about' } })
  about!: string | null;

  /** Both or none. */
  @ValidateBy({ name: 'rate', validator: { validate: (v, of) => (v === null) === ((of?.object as ServiceBody).unit === null) && (v === null || isRate(v)), defaultMessage: () => 'rate' } })
  rate!: number | null;

  @OrNull()
  @IsIn(RATE_UNITS)
  unit!: RateUnit | null;
}
class FileQuery {
  @IsIn(SHOP_FILE_KINDS)
  kind!: ShopFileKind;
}
class OrderBody {
  @IsUUID(undefined, { each: true })
  @ArrayMaxSize(SHOP_FILES.PHOTO.most)
  ids!: string[];
}

/** What the logged-in vendor offers, with photo and rate (P6; Phase 8.2). */
@ApiTags('vendor')
@Controller('vendor/services')
@Feature('services')
@UseGuards(SessionGuard, RolesGuard)
@Roles('VENDOR')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  @ForALook()
  list(@CurrentMember() member: AuthMember, @Query() query: ListQuery): Promise<ListPage<ServiceView>> {
    return this.services.list(member, query);
  }

  @Post()
  @PublicWords()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  add(@CurrentMember() member: AuthMember, @Body() body: ServiceBody): Promise<{ id: string }> {
    return this.services.add(member, { ...body, about: body.about || null });
  }

  @Post(':id')
  @PublicWords()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ServiceBody): Promise<void> {
    await this.services.change(member, id, { ...body, about: body.about || null });
  }

  /** The request body is the picture itself. */
  @Post(':id/photo')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.NO_CONTENT)
  async photo(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Req() req: IncomingMessage): Promise<void> {
    await this.services.photo(member, id, req);
  }

  @Post(':id/photo/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePhoto(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.services.removePhoto(member, id);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.services.remove(member, id);
  }

  @Post(':id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.services.restore(member, id);
  }
}

/** Photos and videos of the old work of the logged-in vendor (P6 Portfolio; Phase 8.2). */
@ApiTags('vendor')
@Controller('vendor/work')
@Feature('oldWork')
@UseGuards(SessionGuard, RolesGuard)
@Roles('VENDOR')
export class ShopFilesController {
  constructor(private readonly files: ShopFilesService) {}

  @Get()
  @ForALook()
  list(@CurrentMember() member: AuthMember): Promise<{ files: ShopFileView[]; videoMinutes: number; photos: number }> {
    return this.files.list(member);
  }

  /** The request body is the file itself. */
  @Post('files')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  add(@CurrentMember() member: AuthMember, @Query() { kind }: FileQuery, @Req() req: IncomingMessage): Promise<ShopFileView> {
    return this.files.add(member, kind, req);
  }

  @Post('files/order')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async order(@CurrentMember() member: AuthMember, @Body() body: OrderBody): Promise<void> {
    await this.files.order(member, body.ids);
  }

  @Post('files/:file/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('file', ParseUUIDPipe) file: string): Promise<void> {
    await this.files.remove(member, file);
  }

  @Post('files/:file/restore')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  restore(@CurrentMember() member: AuthMember, @Param('file', ParseUUIDPipe) file: string): Promise<ShopFileView> {
    return this.files.restore(member, file);
  }
}
