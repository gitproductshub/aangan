import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { type HelpTopic, LIMITS, type NoticeHours, type TicketCategory } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { AccountRole, HelpArticle, Prisma, ReadyReply } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { refuse } from '../listings/listing-refusal.js';
import { TranslationService } from '../translation/translation.service.js';
import { TranslationError } from '../translation/translation.types.js';

export interface ThreeTexts {
  en: string;
  hi: string;
  gu: string;
}
export interface ArticleInput {
  topic: HelpTopic;
  roles: AccountRole[];
  question: ThreeTexts;
  answer: ThreeTexts;
  video: string | null;
}
export interface ArticleView extends ArticleInput {
  id: string;
  shown: boolean;
}
export interface ArticleFilter {
  topic?: HelpTopic;
  /** Only those with a video: the list of the videos. */
  video?: '1';
}
export interface ReplyInput {
  category: TicketCategory | null;
  name: ThreeTexts;
  words: ThreeTexts;
}
export interface ReplyView extends ReplyInput {
  id: string;
  shown: boolean;
}
export interface NoticeInput {
  roles: AccountRole[];
  words: ThreeTexts;
  hours: NoticeHours;
}
export interface NoticeView {
  id: string;
  roles: AccountRole[];
  words: ThreeTexts;
  createdAt: string;
  endsAt: string;
  running: boolean;
  by: string | null;
}

const articleData = (a: ArticleInput) => ({ topic: a.topic, roles: a.roles, questionEn: a.question.en, questionHi: a.question.hi, questionGu: a.question.gu, answerEn: a.answer.en, answerHi: a.answer.hi, answerGu: a.answer.gu, videoUrl: a.video });
const articleView = (r: HelpArticle): ArticleView => ({
  id: r.id,
  topic: r.topic as HelpTopic,
  roles: r.roles as AccountRole[],
  question: { en: r.questionEn, hi: r.questionHi, gu: r.questionGu },
  answer: { en: r.answerEn, hi: r.answerHi, gu: r.answerGu },
  video: r.videoUrl,
  shown: r.shown,
});
const replyData = (r: ReplyInput) => ({ category: r.category, nameEn: r.name.en, nameHi: r.name.hi, nameGu: r.name.gu, wordsEn: r.words.en, wordsHi: r.words.hi, wordsGu: r.words.gu });
const replyView = (r: ReadyReply): ReplyView => ({ id: r.id, category: r.category as TicketCategory | null, name: { en: r.nameEn, hi: r.nameHi, gu: r.nameGu }, words: { en: r.wordsEn, hi: r.wordsHi, gu: r.wordsGu }, shown: r.shown });

/** What staff with the right `content.help` change (P7 "Help content"; Phase 9.10). Nothing is deleted, only hidden; every change is in the change log. */
@Injectable()
export class HelpContentService {
  constructor(
    private readonly database: DatabaseService,
    private readonly translation: TranslationService,
    private readonly live: LiveEvents,
  ) {}

  articles(by: AuthMember, { topic, video, ...query }: ListQuery & ArticleFilter): Promise<ListPage<ArticleView>> {
    const filter: Prisma.HelpArticleWhereInput = { topic, ...(video && { videoUrl: { not: null } }) };
    return this.database.run(actorOf(by), async (db) => {
      const page = await readListPage(by.role, query, 'desc', ({ where, ...args }) => db.helpArticle.findMany({ ...args, where: { AND: [filter, where] } }), () => db.helpArticle.count({ where: filter }));
      return { ...page, items: page.items.map(articleView) };
    });
  }

  /** A new one stands at the end of its subject. */
  addArticle(by: AuthMember, input: ArticleInput): Promise<{ id: string }> {
    return this.database.run(actorOf(by), async (db) => {
      const last = await db.helpArticle.aggregate({ where: { topic: input.topic }, _max: { position: true } });
      const { id } = await db.helpArticle.create({ data: { ...articleData(input), position: (last._max.position ?? 0) + 10 }, select: { id: true } });
      await this.log(db, by, 'help.article_add', id, input.question.en);
      return { id };
    });
  }

  async changeArticle(by: AuthMember, id: string, input: ArticleInput): Promise<void> {
    await this.database.run(actorOf(by), async (db) => {
      const before = await this.article(db, by, id);
      await db.helpArticle.update({ where: { id }, data: articleData(input), select: { id: true } });
      await this.log(db, by, 'help.article_change', id, input.question.en, before.questionEn);
    });
  }

  async showArticle(by: AuthMember, id: string, shown: boolean): Promise<void> {
    await this.database.run(actorOf(by), async (db) => {
      const row = await this.article(db, by, id);
      if (row.shown === shown) return;
      await db.helpArticle.update({ where: { id }, data: { shown }, select: { id: true } });
      await this.log(db, by, shown ? 'help.article_show' : 'help.article_hide', id, row.questionEn);
    });
  }

  replies(by: AuthMember, { category, ...query }: ListQuery & { category?: TicketCategory }): Promise<ListPage<ReplyView>> {
    return this.database.run(actorOf(by), async (db) => {
      const page = await readListPage(by.role, query, 'desc', ({ where, ...args }) => db.readyReply.findMany({ ...args, where: { AND: [{ category }, where] } }), () => db.readyReply.count({ where: { category } }));
      return { ...page, items: page.items.map(replyView) };
    });
  }

  addReply(by: AuthMember, input: ReplyInput): Promise<{ id: string }> {
    return this.database.run(actorOf(by), async (db) => {
      const last = await db.readyReply.aggregate({ where: { category: input.category }, _max: { position: true } });
      const { id } = await db.readyReply.create({ data: { ...replyData(input), position: (last._max.position ?? 0) + 10 }, select: { id: true } });
      await this.log(db, by, 'help.reply_add', id, input.name.en);
      return { id };
    });
  }

  async changeReply(by: AuthMember, id: string, input: ReplyInput): Promise<void> {
    await this.database.run(actorOf(by), async (db) => {
      const before = await this.reply(db, by, id);
      await db.readyReply.update({ where: { id }, data: replyData(input), select: { id: true } });
      await this.log(db, by, 'help.reply_change', id, input.name.en, before.nameEn);
    });
  }

  async showReply(by: AuthMember, id: string, shown: boolean): Promise<void> {
    await this.database.run(actorOf(by), async (db) => {
      const row = await this.reply(db, by, id);
      if (row.shown === shown) return;
      await db.readyReply.update({ where: { id }, data: { shown }, select: { id: true } });
      await this.log(db, by, shown ? 'help.reply_show' : 'help.reply_hide', id, row.nameEn);
    });
  }

  /** Newest first: what runs now and what is over. */
  notices(by: AuthMember, query: ListQuery): Promise<ListPage<NoticeView>> {
    return this.database.run(actorOf(by), async (db) => {
      const page = await readListPage(by.role, query, 'desc', ({ where, ...args }) => db.problemNotice.findMany({ ...args, where }), () => db.problemNotice.count());
      const people = await db.$queryRaw<{ id: string; name: string }[]>`SELECT id, name FROM app_team_names(${page.items.map((n) => n.createdBy).filter((id) => id !== null)}::uuid[])`;
      const now = new Date();
      return { ...page, items: page.items.map((n) => ({ id: n.id, roles: n.roles as AccountRole[], words: { en: n.wordsEn, hi: n.wordsHi, gu: n.wordsGu }, createdAt: n.createdAt.toISOString(), endsAt: n.endsAt.toISOString(), running: n.endsAt > now, by: people.find((p) => p.id === n.createdBy)?.name ?? null })) };
    });
  }

  async addNotice(by: AuthMember, { roles, words, hours }: NoticeInput): Promise<{ id: string }> {
    const added = await this.database.run(actorOf(by), async (db) => {
      const now = new Date();
      // Two at the same moment: the second one waits here.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('problem_notices'))`;
      if ((await db.problemNotice.count({ where: { endsAt: { gt: now } } })) >= LIMITS.notices) throw refuse('NOTICES_FULL', HttpStatus.CONFLICT);
      const { id } = await db.problemNotice.create({ data: { roles, wordsEn: words.en, wordsHi: words.hi, wordsGu: words.gu, createdBy: by.userId, createdAt: now, endsAt: new Date(now.getTime() + hours * 3_600_000) }, select: { id: true } });
      await this.log(db, by, 'help.notice_add', id, words.en);
      return { id };
    });
    this.live.tellAll('notices');
    return added;
  }

  /** "It works again". */
  async endNotice(by: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(by), async (db) => {
      const row = await db.problemNotice.findUnique({ where: { id }, select: { endsAt: true, wordsEn: true } });
      if (!row) throw new NotFoundException();
      const now = new Date();
      if (row.endsAt <= now) return;
      await db.problemNotice.update({ where: { id }, data: { endsAt: now }, select: { id: true } });
      await this.log(db, by, 'help.notice_end', id, row.wordsEn);
    });
    this.live.tellAll('notices');
  }

  /** Hindi and Gujarati out of the English, to read and correct; nothing is saved. The translator never runs inside a database transaction. */
  async translate(texts: string[]): Promise<{ hi: string[]; gu: string[] }> {
    try {
      const { hi, gu } = await this.translation.fromEnglish(texts, ['hi', 'gu']);
      return { hi, gu };
    } catch (error) {
      if (error instanceof TranslationError) throw refuse(error.code, HttpStatus.CONFLICT);
      throw error;
    }
  }

  /** A test person sees the real ones too, but changes only his own. */
  private async article(db: Db, by: AuthMember, id: string): Promise<HelpArticle> {
    const row = await db.helpArticle.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    if (row.isTest !== (by.test ?? false)) throw refuse('NOT_A_TEST', HttpStatus.CONFLICT);
    return row;
  }
  private async reply(db: Db, by: AuthMember, id: string): Promise<ReadyReply> {
    const row = await db.readyReply.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    if (row.isTest !== (by.test ?? false)) throw refuse('NOT_A_TEST', HttpStatus.CONFLICT);
    return row;
  }

  private log(db: Db, by: AuthMember, action: AuditAction, entityId: string, to: string, from = to): Promise<void> {
    return writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action, entityType: 'help_content', entityId, details: { from, to } });
  }
}
