import type { IncomingMessage, ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsObject, IsUUID, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { LIMITS, PERSON_COMPLAINTS, type PersonComplaint, TICKET_CATEGORIES, TICKET_FILE_KINDS, type TicketCategory, type TicketFileKind } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { Roles, RolesGuard, Team } from '../auth/roles.guard.js';
import { AlwaysOn } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanLines, IsTicketText } from '../common/validators.js';
import { FILE_SIZES, type FileSize } from '../files/file-links.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type KnownPeople, type MyTicketFull, type MyTicketLine, MyTicketsService, type NewTicket } from './my-tickets.service.js';
import type { OpenedFile } from './ticket-files.service.js';

class ComplaintBody {
  @IsIn(PERSON_COMPLAINTS)
  kind!: PersonComplaint;

  @IsOptional()
  @IsUUID()
  aboutId?: string;
}
class TicketBody implements NewTicket {
  @IsIn(TICKET_CATEGORIES)
  category!: TicketCategory;

  @CleanLines()
  @IsTicketText()
  words!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  page?: string;

  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{4,40}$/)
  errorCode?: string;

  @IsOptional()
  @Matches(/^[A-Za-z0-9._-]{1,40}$/)
  appVersion?: string;

  @IsOptional()
  @IsBoolean()
  fromError?: boolean;

  /** Always with the kind MEMBER. */
  @ValidateIf((b: TicketBody) => b.category === 'MEMBER' || b.complaint !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => ComplaintBody)
  complaint?: ComplaintBody;
}
class ReplyBody {
  @CleanLines()
  @IsTicketText()
  words!: string;
}
class RateBody {
  @IsInt()
  @Min(1)
  @Max(5)
  stars!: number;

  @IsOptional()
  @CleanLines()
  @IsString()
  @MaxLength(LIMITS.note)
  words?: string;
}
export class TicketFileQuery {
  @IsIn(TICKET_FILE_KINDS)
  kind!: TicketFileKind;
}
const header = (req: IncomingMessage, name: string) => {
  const value = req.headers[name];
  return typeof value === 'string' ? value : undefined;
};
/** A file of a ticket as an answer: never kept by the browser. */
export function answerWithFile(res: ServerResponse, id: string, { type, file }: OpenedFile): void {
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', file.length);
  res.setHeader('Cache-Control', 'private, no-store');
  if (type === 'application/pdf') res.setHeader('Content-Disposition', `inline; filename="aangan-${id.slice(-8)}.pdf"`);
  res.end(file);
}

/** Support for every member, also while the account waits, is on hold or its demo is over: just then he needs it (Common p4; Phase 9.2). */
@ApiTags('support')
@Controller('my-tickets')
@AlwaysOn()
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')
@Team('MANAGER', 'SALES', 'OUT')
export class MyTicketsController {
  constructor(private readonly tickets: MyTicketsService) {}

  @Get()
  @ForALook()
  list(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<MyTicketLine>> {
    return this.tickets.list(member, page);
  }

  @Get('numbers')
  @ForALook()
  async numbers(@CurrentMember() member: AuthMember): Promise<{ unread: number }> {
    return { unread: await this.tickets.unread(member) };
  }

  /** About whom he can complain. */
  @Get('people')
  people(@CurrentMember() member: AuthMember): Promise<KnownPeople> {
    return this.tickets.people(member);
  }

  @Post()
  @Idempotent()
  add(@CurrentMember() member: AuthMember, @Body() body: TicketBody, @Req() req: IncomingMessage): Promise<{ id: string; number: number; messageId: string; answerBy: string }> {
    return this.tickets.add(member, body, { userAgent: header(req, 'user-agent'), mobile: header(req, 'sec-ch-ua-mobile') });
  }

  @Get(':id')
  @ForALook()
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<MyTicketFull> {
    return this.tickets.one(member, id);
  }

  @Post(':id/seen')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  seen(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.tickets.seen(member, id);
  }

  @Post(':id/reply')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  reply(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { words }: ReplyBody): Promise<{ messageId: string }> {
    return this.tickets.reply(member, id, words);
  }

  @Post(':id/rate')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  rate(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { stars, words }: RateBody): Promise<void> {
    return this.tickets.rate(member, id, stars, words);
  }

  /** The request body is the file itself. */
  @Post(':id/messages/:message/files')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  addFile(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('message', ParseUUIDPipe) message: string, @Query() { kind }: TicketFileQuery, @Req() req: IncomingMessage): Promise<{ id: string }> {
    return this.tickets.addFile(member, id, message, kind, req);
  }

  @Get(':id/files/:file/:size')
  @SkipThrottle({ account: true })
  async file(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('file', ParseUUIDPipe) file: string, @Param('size', new ParseEnumPipe(FILE_SIZES)) size: FileSize, @Res() res: ServerResponse): Promise<void> {
    answerWithFile(res, file, await this.tickets.openFile(member, id, file, size));
  }
}
