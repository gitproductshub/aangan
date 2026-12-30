import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsString, ValidateBy, ValidateIf, ValidateNested } from 'class-validator';
import { cleanLines, isTextKey, LIMITS, TEXT_AREAS, type TextArea } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type NewText, TextsAdminService, type TextView } from './texts-admin.service.js';

/** The same words can stand in many places ("Save"): they change together. */
const MOST_PLACES = 300;
const NewWords = () => (target: object, key: string) => {
  ValidateIf((_, value) => value !== null)(target, key);
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? cleanLines(value) : value))(target, key);
  IsString()(target, key);
  ValidateBy({ name: 'ownText', validator: { validate: (v) => typeof v === 'string' && v.length > 0 && v.length <= LIMITS.ownText, defaultMessage: () => 'text' } })(target, key);
};
class NewTextBody implements NewText {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MOST_PLACES)
  @ArrayUnique()
  @ValidateBy({ name: 'textKey', validator: { validate: isTextKey, defaultMessage: () => 'key' } }, { each: true })
  keys!: string[];

  @NewWords()
  en!: string | null;

  @NewWords()
  hi!: string | null;

  @NewWords()
  gu!: string | null;
}
class TextsBody {
  @IsIn(TEXT_AREAS)
  area!: TextArea;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => NewTextBody)
  texts!: NewTextBody[];
}
class TextsQuery {
  @IsIn(['NEWS', 'EMAIL'])
  area!: 'NEWS' | 'EMAIL';
}
/** The words of Aangan in three languages (P1; Phase 10.11). */
@ApiTags('admin')
@Controller('admin/texts')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class TextsController {
  constructor(private readonly texts: TextsAdminService) {}

  @Get()
  async view(@Query() { area }: TextsQuery): Promise<{ items: TextView[] }> {
    return { items: await this.texts.view(area) };
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { area, texts }: TextsBody): Promise<void> {
    await this.texts.change(admin, area, texts);
  }
}
