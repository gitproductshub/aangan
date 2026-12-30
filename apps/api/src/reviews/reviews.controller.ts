import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { LIMITS, REVIEW_STATES, type ReviewState } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type ReviewLine, type ReviewNumbers, ReviewsService } from './reviews.service.js';

class ReviewsQuery extends ListQuery {
  @IsIn(REVIEW_STATES)
  state!: ReviewState;

  /** Those of the test accounts instead of the real ones. */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';

  /** This one alone: a line of the to-do list. */
  @IsOptional()
  @IsUUID()
  only?: string;
}
class ReviewNumbersQuery {
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}
/** The words he read: another text meanwhile is not decided with them. */
class ShowBody {
  @IsString()
  @MaxLength(LIMITS.reviewWords)
  words!: string;
}
class RefuseBody extends ReasonBody {
  @IsString()
  @MaxLength(LIMITS.reviewWords)
  words!: string;
}

@ApiTags('admin')
@Controller('admin/reviews')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  list(@CurrentMember() admin: AuthMember, @Query() { state, test, only, ...page }: ReviewsQuery): Promise<ListPage<ReviewLine>> {
    return this.reviews.list(admin, state, test === '1', page, only);
  }

  @Get('numbers')
  numbers(@CurrentMember() admin: AuthMember, @Query() { test }: ReviewNumbersQuery): Promise<ReviewNumbers> {
    return this.reviews.numbers(admin, test === '1');
  }

  @Post(':id/show')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async show(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { words }: ShowBody): Promise<void> {
    await this.reviews.decide(admin, id, words, null);
  }

  /** The customer reads the reason. */
  @Post(':id/refuse')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async refuse(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { words, reason }: RefuseBody): Promise<void> {
    await this.reviews.decide(admin, id, words, reason);
  }
}
