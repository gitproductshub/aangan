import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { HELP_TOPICS, type HelpTopic, isHelpText, isHelpVideo, LIMITS, NOTICE_HOURS, type NoticeHours, TICKET_CATEGORIES, type TicketCategory } from '@aangan/validation';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional, IsString, MaxLength, ValidateBy, ValidateNested } from 'class-validator';
import { MEMBER_ROLES } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanLines, OrNull, Trim } from '../common/validators.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type ArticleInput, type ArticleView, HelpContentService, type NoticeInput, type NoticeView, type ReplyInput, type ReplyView, type ThreeTexts } from './help-content.service.js';

const IsHelp = (most: number) => ValidateBy({ name: 'helpText', validator: { validate: (v) => isHelpText(v, most), defaultMessage: () => 'text' } });
/** One text in the three languages, each to so many characters. */
function threeOf(most: number) {
  class Three implements ThreeTexts {
    @CleanLines()
    @IsHelp(most)
    en!: string;

    @CleanLines()
    @IsHelp(most)
    hi!: string;

    @CleanLines()
    @IsHelp(most)
    gu!: string;
  }
  return Three;
}
const Question = threeOf(LIMITS.helpQuestion);
const Answer = threeOf(LIMITS.helpAnswer);
const ReplyName = threeOf(LIMITS.replyName);
const ReplyWords = threeOf(LIMITS.ticketWords);
const NoticeWords = threeOf(LIMITS.noticeWords);

class ForRoles {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(MEMBER_ROLES, { each: true })
  roles!: AccountRole[];
}
class ArticlesQuery extends ListQuery {
  @IsOptional()
  @IsIn(HELP_TOPICS)
  topic?: HelpTopic;

  @IsOptional()
  @IsIn(['1'])
  video?: '1';
}
class ArticleBody extends ForRoles implements ArticleInput {
  @IsIn(HELP_TOPICS)
  topic!: HelpTopic;

  @ValidateNested()
  @Type(() => Question)
  question!: ThreeTexts;

  @ValidateNested()
  @Type(() => Answer)
  answer!: ThreeTexts;

  @OrNull()
  @Trim()
  @ValidateBy({ name: 'helpVideo', validator: { validate: isHelpVideo, defaultMessage: () => 'video' } })
  video!: string | null;
}
class RepliesQuery extends ListQuery {
  @IsOptional()
  @IsIn(TICKET_CATEGORIES)
  category?: TicketCategory;
}
class ReplyBody implements ReplyInput {
  @OrNull()
  @IsIn(TICKET_CATEGORIES)
  category!: TicketCategory | null;

  @ValidateNested()
  @Type(() => ReplyName)
  name!: ThreeTexts;

  @ValidateNested()
  @Type(() => ReplyWords)
  words!: ThreeTexts;
}
class NoticeBody extends ForRoles implements NoticeInput {
  @ValidateNested()
  @Type(() => NoticeWords)
  words!: ThreeTexts;

  @IsIn(NOTICE_HOURS)
  hours!: NoticeHours;
}
class ShownBody {
  @IsBoolean()
  shown!: boolean;
}
class TranslateBody {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @IsString({ each: true })
  @MaxLength(LIMITS.ticketWords, { each: true })
  texts!: string[];
}

/** Staff > "Help and notices" (P7 "Help content"; Phase 9.10): only staff with the right; Super Admin gets his own way in Part 10. */
@ApiTags('support')
@Controller('help-content')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('content.help')
export class HelpContentController {
  constructor(private readonly content: HelpContentService) {}

  @Get('articles')
  articles(@CurrentMember() by: AuthMember, @Query() query: ArticlesQuery): Promise<ListPage<ArticleView>> {
    return this.content.articles(by, query);
  }

  @Post('articles')
  @Idempotent()
  addArticle(@CurrentMember() by: AuthMember, @Body() body: ArticleBody): Promise<{ id: string }> {
    return this.content.addArticle(by, body);
  }

  @Post('articles/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent()
  changeArticle(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ArticleBody): Promise<void> {
    return this.content.changeArticle(by, id, body);
  }

  @Post('articles/:id/shown')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent()
  showArticle(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { shown }: ShownBody): Promise<void> {
    return this.content.showArticle(by, id, shown);
  }

  @Get('replies')
  replies(@CurrentMember() by: AuthMember, @Query() query: RepliesQuery): Promise<ListPage<ReplyView>> {
    return this.content.replies(by, query);
  }

  @Post('replies')
  @Idempotent()
  addReply(@CurrentMember() by: AuthMember, @Body() body: ReplyBody): Promise<{ id: string }> {
    return this.content.addReply(by, body);
  }

  @Post('replies/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent()
  changeReply(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReplyBody): Promise<void> {
    return this.content.changeReply(by, id, body);
  }

  @Post('replies/:id/shown')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent()
  showReply(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { shown }: ShownBody): Promise<void> {
    return this.content.showReply(by, id, shown);
  }

  @Get('notices')
  notices(@CurrentMember() by: AuthMember, @Query() query: ListQuery): Promise<ListPage<NoticeView>> {
    return this.content.notices(by, query);
  }

  @Post('notices')
  @Idempotent()
  addNotice(@CurrentMember() by: AuthMember, @Body() body: NoticeBody): Promise<{ id: string }> {
    return this.content.addNotice(by, body);
  }

  @Post('notices/:id/end')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent()
  endNotice(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.content.endNotice(by, id);
  }

  /** Changes nothing; the letters are counted, so sending it again asks nobody twice. */
  @Post('translate')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  translate(@Body() { texts }: TranslateBody): Promise<{ hi: string[]; gu: string[] }> {
    return this.content.translate(texts);
  }
}
