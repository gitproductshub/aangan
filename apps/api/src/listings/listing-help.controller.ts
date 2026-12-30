import type { IncomingMessage } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsIn, IsUUID } from 'class-validator';
import { FILE_RULES, LISTING_PURPOSES, type ListingPurpose } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { ListingBody } from './listing-body.js';
import type { ListingFile } from './listing-files.js';
import { type HelpedListing, ListingHelpService } from './listing-help.service.js';
import { PublicWords } from '../words/public-words.decorator.js';

class StartBody {
  @IsUUID()
  memberId!: string;

  @IsIn(LISTING_PURPOSES)
  purpose!: ListingPurpose;

  @IsUUID()
  typeId!: string;
}
class FileQuery {
  @IsIn(['PHOTO', 'VIDEO'])
  kind!: 'PHOTO' | 'VIDEO';
}
class OrderBody {
  @IsUUID(undefined, { each: true })
  @ArrayMaxSize(FILE_RULES.PHOTO.most)
  ids!: string[];
}

/** "Put a property in for this member, and make it his" (P7 "Listing"; Phase 9.7): the steps of "Add property", written by Aangan. */
@ApiTags('admin')
@Controller('help-listings')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('listings.edit')
export class ListingHelpController {
  constructor(private readonly help: ListingHelpService) {}

  @Post()
  @Idempotent()
  start(@CurrentMember() by: AuthMember, @Body() { memberId, purpose, typeId }: StartBody): Promise<{ id: string }> {
    return this.help.start(by, memberId, { purpose, typeId });
  }

  @Get(':id')
  one(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<HelpedListing> {
    return this.help.one(by, id);
  }

  @Post(':id/save')
  @PublicWords()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ListingBody): Promise<void> {
    await this.help.save(by, id, body);
  }

  @Post(':id/send')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  send(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<{ status: 'WAITING' | 'LIVE' | 'DRAFT' }> {
    return this.help.send(by, id, reason);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.help.remove(by, id);
  }

  /** The request body is the photo or the video itself. */
  @Post(':id/files')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  add(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() { kind }: FileQuery, @Req() req: IncomingMessage): Promise<ListingFile> {
    return this.help.addFile(by, id, kind, req);
  }

  @Post(':id/files/order')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async order(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { ids }: OrderBody): Promise<void> {
    await this.help.orderFiles(by, id, ids);
  }

  @Post(':id/files/:file/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeFile(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('file', ParseUUIDPipe) file: string): Promise<void> {
    await this.help.removeFile(by, id, file);
  }

  @Post(':id/files/:file/restore')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  restoreFile(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('file', ParseUUIDPipe) file: string): Promise<ListingFile> {
    return this.help.restoreFile(by, id, file);
  }
}
