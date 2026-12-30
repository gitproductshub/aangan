import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import type { HelpTopic } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { Roles, RolesGuard, Team } from '../auth/roles.guard.js';
import { AlwaysOn } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { DatabaseService } from '../database/database.service.js';

const LANGUAGES = ['en', 'hi', 'gu'] as const;
class LanguageQuery {
  @IsIn(LANGUAGES)
  lang!: (typeof LANGUAGES)[number];
}
export interface HelpArticleLine {
  id: string;
  topic: HelpTopic;
  question: string;
  answer: string;
  /** Only where a real one was put in. */
  video: string | null;
}
const WORDS = { en: ['questionEn', 'answerEn'], hi: ['questionHi', 'answerHi'], gu: ['questionGu', 'answerGu'] } as const;

/** The questions with answers of the help page, for the role that is logged in, in his language (Common p3 and p4; Phase 9.2). */
@ApiTags('support')
@Controller('help-articles')
@AlwaysOn()
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')
@Team('MANAGER', 'SALES', 'OUT')
export class HelpArticlesController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  @ForALook()
  async list(@CurrentMember() member: AuthMember, @Query() { lang }: LanguageQuery): Promise<HelpArticleLine[]> {
    const [question, answer] = WORDS[lang];
    const rows = await this.database.run(actorOf(member), (db) => db.helpArticle.findMany({ where: { shown: true, roles: { has: member.role } }, orderBy: [{ topic: 'asc' }, { position: 'asc' }, { id: 'asc' }] }));
    return rows.map((r) => ({ id: r.id, topic: r.topic as HelpTopic, question: r[question], answer: r[answer], video: r.videoUrl }));
  }
}
