import type { IncomingMessage } from 'node:http';
import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { FILE_KINDS, FILE_RULES, type FileKind, LIMITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import type { ListingFile } from './listing-files.js';
import { ListingFilesService } from './listing-files.service.js';

class AddFileQuery {
  @IsIn(FILE_KINDS)
  kind!: FileKind;

  /** Of a PDF. */
  @IsOptional()
  @IsString()
  @CleanText()
  @MaxLength(LIMITS.fileName)
  name?: string;
}
class OrderBody {
  @IsUUID(undefined, { each: true })
  @ArrayMaxSize(FILE_RULES.PHOTO.most)
  ids!: string[];
}

/** Photos, video and PDFs of a member's own property (Phase 3.3). */
@ApiTags('my-listings')
@Controller('my-listings/:id/files')
@Feature('listings')
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER', 'BROKER', 'DEVELOPER')
export class ListingFilesController {
  constructor(private readonly files: ListingFilesService) {}

  /** The request body is the file itself. */
  @Post()
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  add(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() query: AddFileQuery, @Req() req: IncomingMessage): Promise<ListingFile> {
    return this.files.add(member, id, query, req);
  }

  @Post('order')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async order(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: OrderBody): Promise<void> {
    await this.files.order(member, id, body.ids);
  }

  @Post(':file/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('file', ParseUUIDPipe) file: string): Promise<void> {
    await this.files.remove(member, id, file);
  }

  /** "Undo", for some minutes. */
  @Post(':file/restore')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('file', ParseUUIDPipe) file: string): Promise<ListingFile> {
    return this.files.restore(member, id, file);
  }
}
