import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, ValidateBy } from 'class-validator';
import { BANNED_WORDS, isBannedWord, MOST_BANNED_WORDS } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type WordPlace, WordsService } from './words.service.js';

const IsBannedWord = (each: boolean) => ValidateBy({ name: 'bannedWord', validator: { validate: isBannedWord, defaultMessage: () => 'word' } }, { each });
class WordsBody extends ReasonBody {
  @IsArray()
  @ArrayMaxSize(MOST_BANNED_WORDS)
  @ArrayUnique()
  @IsBannedWord(true)
  words!: string[];
}
class PlacesQuery {
  @IsBannedWord(false)
  word!: string;
}

/** Aangan control > "Words that are not allowed" (P1; Phase 10.10). */
@ApiTags('admin')
@Controller('admin/words')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class WordsController {
  constructor(private readonly words: WordsService) {}

  @Get()
  async view(): Promise<{ words: readonly string[]; defaults: readonly string[] }> {
    return { words: await this.words.current(), defaults: BANNED_WORDS };
  }

  @Get('places')
  async places(@CurrentMember() admin: AuthMember, @Query() { word }: PlacesQuery): Promise<{ items: WordPlace[] }> {
    return { items: await this.words.places(admin, word) };
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { words, reason }: WordsBody): Promise<void> {
    await this.words.change(admin, words, reason);
  }
}
