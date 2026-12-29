import type { IncomingMessage, ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsOptional, IsString, IsInt, IsPositive, IsUUID, Max, MaxLength, ValidateIf } from 'class-validator';
import { LIMITS, TICKET_CATEGORIES, TICKET_PRIORITIES, type TicketCategory, type TicketPriority } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanLines, CleanText, IsAanganEmail, IsFullName, IsIndianMobile, IsTicketText, Trim } from '../common/validators.js';
import { FILE_SIZES, type FileSize } from '../files/file-links.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { answerWithFile, TicketFileQuery } from './my-tickets.controller.js';
import { type ReadyReplyView, SENT_TO, type SentTo, type TeamTicketFull, type TeamTicketLine, TeamTicketsService, TICKET_VIEWS, type TicketNumbers, type TicketPerson, type TicketView } from './team-tickets.service.js';
import { AFTER, type After, BY_HAND, type FeaturedAsk, type HandTicket, type TicketChange, TicketWorkService } from './ticket-work.service.js';

const YES = ['1'] as const;
class TicketListQuery extends ListQuery {
  @IsIn(TICKET_VIEWS)
  view!: TicketView;

  @IsOptional()
  @IsIn([...TICKET_CATEGORIES, 'WARNING'])
  category?: TicketCategory;

  @IsOptional()
  @IsIn(YES)
  urgent?: '1';

  @IsOptional()
  @IsIn(YES)
  late?: '1';

  /** Super Admin: those of the test accounts instead of the real ones. */
  @IsOptional()
  @IsIn(YES)
  test?: '1';

  /** The number of a ticket; or name, full 10-digit phone or email of the member. */
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
class TestQuery {
  /** Super Admin: those of the test accounts instead of the real ones. */
  @IsOptional()
  @IsIn(YES)
  test?: '1';
}
class PersonQuery {
  @ValidateIf((q: PersonQuery) => q.email === undefined)
  @IsIndianMobile()
  phone?: string;

  @IsOptional()
  @Trim()
  @IsAanganEmail()
  email?: string;
}
class HandBody implements HandTicket {
  @IsIn(BY_HAND)
  source!: HandTicket['source'];

  @IsIn(TICKET_CATEGORIES)
  category!: TicketCategory;

  @IsIn(TICKET_PRIORITIES)
  priority!: TicketPriority;

  @CleanLines()
  @IsTicketText()
  words!: string;

  @IsOptional()
  @IsIndianMobile()
  phone?: string;

  @IsOptional()
  @Trim()
  @IsAanganEmail()
  email?: string;

  @IsOptional()
  @CleanText()
  @IsFullName()
  name?: string;

  @IsOptional()
  @IsBoolean()
  solved?: boolean;
}
class WordsBody {
  @CleanLines()
  @IsTicketText()
  words!: string;
}
class FeaturedBody extends WordsBody implements FeaturedAsk {
  @IsUUID()
  listingId!: string;

  @IsIn(BY_HAND)
  source!: FeaturedAsk['source'];
}
class AnswerBody extends WordsBody {
  @IsIn(AFTER)
  after!: After;
}
class ChangeBody implements TicketChange {
  @IsOptional()
  @IsIn(TICKET_CATEGORIES)
  category?: TicketCategory;

  @IsOptional()
  @IsIn(TICKET_PRIORITIES)
  priority?: TicketPriority;

  @IsOptional()
  @IsIn(AFTER)
  status?: After;
}
class AssignBody {
  /** null = back to the ones nobody has. */
  @ValidateIf((b: AssignBody) => b.to !== null)
  @IsString()
  @IsUUID()
  to!: string | null;
}

class MergeBody {
  /** The number of the ticket that goes on. */
  @IsInt()
  @IsPositive()
  @Max(999_999_999)
  number!: number;
}
class SendOnBody extends WordsBody {
  /** null = looked at, back to who has it. */
  @ValidateIf((b: SendOnBody) => b.to !== null)
  @IsIn(SENT_TO)
  to!: SentTo | null;
}

/** The inbox of support (P7 "Support tickets"; Phase 9.3): staff with the right, and Super Admin. */
@ApiTags('support')
@Controller('tickets')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('tickets.work')
export class TeamTicketsController {
  constructor(
    private readonly tickets: TeamTicketsService,
    private readonly work: TicketWorkService,
  ) {}

  @Get()
  list(@CurrentMember() by: AuthMember, @Query() { view, category, urgent, late, q, test, ...page }: TicketListQuery): Promise<ListPage<TeamTicketLine>> {
    return this.tickets.list(by, { view, category, urgent: urgent === '1', late: late === '1', q, test: test === '1' }, page);
  }

  @Get('numbers')
  numbers(@CurrentMember() by: AuthMember, @Query() { test }: TestQuery): Promise<TicketNumbers> {
    return this.tickets.numbers(by, test === '1');
  }

  @Get('people')
  people(@CurrentMember() by: AuthMember): Promise<TicketPerson[]> {
    return this.tickets.people(by);
  }

  @Get('replies')
  replies(@CurrentMember() by: AuthMember): Promise<ReadyReplyView[]> {
    return this.tickets.replies(by);
  }

  /** Also who takes complaints says whom one is about. */
  @Get('person')
  @OrStaffWith('tickets.work', 'complaints.work')
  async person(@CurrentMember() by: AuthMember, @Query() of: PersonQuery) {
    return { member: await this.tickets.person(by, of) };
  }

  @Post()
  @Idempotent()
  add(@CurrentMember() by: AuthMember, @Body() body: HandBody): Promise<{ id: string; number: number }> {
    return this.work.add(by, body);
  }

  @Post('featured')
  @Idempotent()
  featured(@CurrentMember() by: AuthMember, @Body() body: FeaturedBody): Promise<{ id: string; number: number }> {
    return this.work.featured(by, body);
  }

  @Get(':id')
  one(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<TeamTicketFull> {
    return this.tickets.one(by, id);
  }

  @Post(':id/answer')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  answer(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { words, after }: AnswerBody): Promise<{ messageId: string }> {
    return this.work.answer(by, id, words, after);
  }

  @Post(':id/note')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  note(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { words }: WordsBody): Promise<{ messageId: string }> {
    return this.work.note(by, id, words);
  }

  @Post(':id/change')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  change(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ChangeBody): Promise<void> {
    return this.work.change(by, id, body);
  }

  @Post(':id/assign')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  assign(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { to }: AssignBody): Promise<void> {
    return this.work.assign(by, id, to);
  }

  @Post(':id/merge')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  merge(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { number }: MergeBody): Promise<{ id: string }> {
    return this.work.merge(by, id, number);
  }

  @Post(':id/send-on')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  sendOn(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { to, words }: SendOnBody): Promise<void> {
    return this.work.sendOn(by, id, to, words);
  }

  /** Not kept for a repeat: the answer holds a full number. */
  @Post(':id/number')
  @HttpCode(HttpStatus.OK)
  number(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ phone: string }> {
    return this.work.phone(by, id);
  }

  /** The request body is the file itself. */
  @Post(':id/messages/:message/files')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  addFile(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('message', ParseUUIDPipe) message: string, @Query() { kind }: TicketFileQuery, @Req() req: IncomingMessage): Promise<{ id: string }> {
    return this.work.addFile(by, id, message, kind, req);
  }

  @Get(':id/files/:file/:size')
  @SkipThrottle({ account: true })
  async file(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('file', ParseUUIDPipe) file: string, @Param('size', new ParseEnumPipe(FILE_SIZES)) size: FileSize, @Res() res: ServerResponse): Promise<void> {
    answerWithFile(res, file, await this.tickets.openFile(by, id, file, size));
  }
}
