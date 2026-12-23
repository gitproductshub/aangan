import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { LIMITS, POLICY_DOCS, type PolicyDoc, policyReady, type PolicySection, type PolicySide, type PolicyTexts, samePolicy } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PolicyService, type PolicyVersionView, publishedOn } from '../policy/policy.service.js';
import { TranslationService } from '../translation/translation.service.js';
import { TranslationError, type TranslationProblem } from '../translation/translation.types.js';
import { actorOf } from './members.service.js';
import { fillKnown, type Known, knownLines, onlyEnglish, plainLines, TARGETS } from './policy-translate.js';

/** save / remove / up / down: the section at `index`; add: a new one after the last. */
export const SECTION_CHANGES = ['save', 'add', 'remove', 'up', 'down'] as const;
export type SectionChange = (typeof SECTION_CHANGES)[number];

interface SectionInput {
  change: SectionChange;
  index: number;
  english?: PolicySide;
  section?: PolicySection;
}

export interface DraftView {
  rev: number;
  savedAt: string;
  texts: PolicyTexts;
}
export interface PolicyEditorView {
  live: PolicyVersionView & { texts: PolicyTexts };
  /** null = nothing changed since the live version. */
  draft: DraftView | null;
}
export interface PolicyVersionRow extends PolicyVersionView {
  id: string;
  publishedAt: string;
  /** Super Admin who published it; null for the first text, or when the account is gone. */
  publishedBy: string | null;
}
export interface PolicyVersionTexts extends PolicyVersionView {
  texts: PolicyTexts;
}

type PolicyErrorCode =
  /** The draft was changed on another screen meanwhile (or published, or thrown away). */
  | 'POLICY_DRAFT_CHANGED'
  /** A language of a section is empty. */
  | 'POLICY_NOT_READY'
  | 'POLICY_SAME'
  | 'POLICY_FULL'
  | 'POLICY_NOT_FOUND'
  | TranslationProblem;
const refuse = (code: PolicyErrorCode, status: HttpStatus) => new HttpException({ statusCode: status, code }, status);

const asJson = (texts: PolicyTexts) => texts as unknown as Prisma.InputJsonValue;
const asTexts = (stored: Prisma.JsonValue) => stored as unknown as PolicyTexts;

/**
 * Super Admin changes the Terms & Conditions and Privacy Policy himself (owner, 23 Dec 2026; Phase 2.2a): one draft that
 * only he sees, then a new version that never changes again. Per section he writes only English (Hindi and Gujarati come by
 * translation) or all three languages himself. When he publishes he says whether every member agrees again (V3-2) or it was only a small fix.
 */
@Injectable()
export class PolicyEditorService {
  constructor(
    private readonly database: DatabaseService,
    private readonly policy: PolicyService,
    private readonly twoFactor: TwoFactorService,
    private readonly translation: TranslationService,
  ) {}

  async view(admin: AuthMember): Promise<PolicyEditorView> {
    const { number, publishedOn, texts } = await this.policy.live(true);
    const draft = await this.database.run(actorOf(admin), (db) => db.policyDraft.findUnique({ where: { id: 1 } }));
    return { live: { number, publishedOn, texts }, draft: draft && { rev: draft.rev, savedAt: draft.savedAt.toISOString(), texts: asTexts(draft.texts) } };
  }

  /**
   * One change of one section. `rev` = the draft the screen shows (0 = none yet, it starts from the live text). save / add:
   * `english` = Hindi and Gujarati come automatically; `section` = he wrote all three himself, kept exactly like that.
   */
  async change(admin: AuthMember, input: SectionInput & { rev: number; doc: PolicyDoc }): Promise<DraftView> {
    const start = await this.start(admin, input.rev);
    const texts: PolicyTexts = { ...start.texts, [input.doc]: changed(start.texts[input.doc], input) };
    if (!input.english) return this.keep(admin, input.rev, start.liveNumber, texts);
    // The English is saved in any case; without Hindi and Gujarati only publishing has to wait.
    // The words this section had until now count first: he may have written them himself.
    const before = input.change === 'save' ? (start.texts[input.doc][input.index] ?? []) : [];
    const done = await this.translated(texts, knownLines(start.sections.concat(before)));
    return this.keep(admin, input.rev, start.liveNumber, done.texts);
  }

  /** Once more for the sections whose Hindi and Gujarati did not come. */
  async translate(admin: AuthMember, rev: number): Promise<DraftView> {
    const start = await this.start(admin, rev);
    const done = await this.translated(start.texts, knownLines(start.sections));
    if (done.problem) throw refuse(done.problem, HttpStatus.CONFLICT);
    return this.keep(admin, rev, start.liveNumber, done.texts);
  }

  async discard(admin: AuthMember): Promise<void> {
    await this.database.run(actorOf(admin), (db) => db.policyDraft.deleteMany({}));
  }

  /** The draft `rev` (what the preview showed) becomes the next version. */
  async publish(admin: AuthMember, { rev, askAgain }: { rev: number; askAgain: boolean }): Promise<PolicyVersionView> {
    await this.twoFactor.requireFresh(admin);
    const now = new Date();
    const number = await this.database.run(actorOf(admin), async (db) => {
      const draft = await db.policyDraft.findUnique({ where: { id: 1 } });
      // Whoever removes the draft first is the only one who publishes it.
      if (!draft || (await db.policyDraft.deleteMany({ where: { rev } })).count === 0) throw refuse('POLICY_DRAFT_CHANGED', HttpStatus.CONFLICT);
      const texts = asTexts(draft.texts);
      if (!policyReady(texts)) throw refuse('POLICY_NOT_READY', HttpStatus.CONFLICT);
      const live = await db.policyVersion.findFirstOrThrow({ orderBy: { number: 'desc' } });
      if (samePolicy(texts, asTexts(live.texts))) throw refuse('POLICY_SAME', HttpStatus.CONFLICT);
      const next = live.number + 1;
      await db.policyVersion.create({ data: { number: next, version: `v${next}`, texts: asJson(texts), askAgain, publishedAt: now, publishedBy: admin.userId } });
      await writeAudit(db, {
        actorUserId: admin.userId,
        actorRole: admin.role,
        action: 'policy.publish',
        entityType: 'policy_version',
        entityId: String(next),
        details: { from: live.number, to: next, askAgain },
      });
      return next;
    });
    await this.policy.live(true);
    return { number, publishedOn: publishedOn(now) };
  }

  async versions(admin: AuthMember, query: ListQuery): Promise<ListPage<PolicyVersionRow>> {
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(
        admin.role,
        query,
        'desc',
        (args) => db.policyVersion.findMany({ ...args, select: { id: true, number: true, publishedAt: true, publishedBy: true } }),
        () => db.policyVersion.count(),
      );
      const people = await db.user.findMany({
        where: { id: { in: page.items.flatMap((v) => v.publishedBy ?? []) } },
        select: { id: true, fullName: true },
      });
      const names = new Map(people.map((p) => [p.id, p.fullName]));
      return {
        ...page,
        items: page.items.map((v) => ({
          id: v.id,
          number: v.number,
          publishedOn: publishedOn(v.publishedAt),
          publishedAt: v.publishedAt.toISOString(),
          publishedBy: names.get(v.publishedBy ?? '') ?? null,
        })),
      };
    });
  }

  async version(admin: AuthMember, id: string): Promise<PolicyVersionTexts> {
    const row = await this.database.run(actorOf(admin), (db) => db.policyVersion.findUnique({ where: { id } }));
    if (!row) throw refuse('POLICY_NOT_FOUND', HttpStatus.NOT_FOUND);
    return { number: row.number, publishedOn: publishedOn(row.publishedAt), texts: asTexts(row.texts) };
  }

  /** The texts a change starts from, and all sections whose words we know: the live ones, then the newer ones of the draft. */
  private async start(admin: AuthMember, rev: number): Promise<{ texts: PolicyTexts; sections: PolicySection[]; liveNumber: number }> {
    const [live, draft] = await this.database.run(actorOf(admin), async (db) => [
      await db.policyVersion.findFirstOrThrow({ orderBy: { number: 'desc' } }),
      await db.policyDraft.findUnique({ where: { id: 1 } }),
    ]);
    if ((draft?.rev ?? 0) !== rev) throw refuse('POLICY_DRAFT_CHANGED', HttpStatus.CONFLICT);
    const published = asTexts(live.texts);
    const texts = draft ? asTexts(draft.texts) : published;
    return { texts, liveNumber: live.number, sections: [published, texts].flatMap((t) => POLICY_DOCS.flatMap((doc) => t[doc])) };
  }

  /** Fills in Hindi and Gujarati. The translator is asked outside any database transaction and only for new lines. */
  private async translated(texts: PolicyTexts, known: Known): Promise<{ texts: PolicyTexts; problem: TranslationProblem | null }> {
    const first = fillKnown(texts, known);
    if (first.missing.length === 0) return { texts: first.texts, problem: null };
    try {
      const { hi, gu } = await this.translation.fromEnglish(plainLines(first.missing), TARGETS);
      const all: Known = new Map([...known, ...first.missing.map((key, i) => [key, { hi: hi[i] ?? '', gu: gu[i] ?? '' }] as const)]);
      return { texts: fillKnown(first.texts, all).texts, problem: null };
    } catch (error) {
      if (!(error instanceof TranslationError)) throw error;
      return { texts: first.texts, problem: error.code };
    }
  }

  /** Saves the draft; two screens that save at the same moment: only the first one wins. */
  private async keep(admin: AuthMember, rev: number, liveNumber: number, texts: PolicyTexts): Promise<DraftView> {
    const savedAt = new Date();
    // A new draft starts at the seconds since Nov 2023: never a number an old screen may still hold from the draft before.
    const next = rev === 0 ? Math.floor(savedAt.getTime() / 1000) - 1_700_000_000 : rev + 1;
    const data = { rev: next, texts: asJson(texts), savedAt, savedBy: admin.userId };
    const saved = await this.database.run(actorOf(admin), async (db) => {
      if (rev !== 0) return db.policyDraft.updateMany({ where: { id: 1, rev }, data });
      // Published on another screen meanwhile: a new draft must not start from the text before that.
      if ((await db.policyVersion.count({ where: { number: { gt: liveNumber } } })) > 0) return { count: 0 };
      return db.policyDraft.createMany({ data: [{ id: 1, ...data }], skipDuplicates: true });
    });
    if (saved.count === 0) throw refuse('POLICY_DRAFT_CHANGED', HttpStatus.CONFLICT);
    return { rev: next, savedAt: savedAt.toISOString(), texts };
  }
}

/** The list of sections after one change. */
function changed(list: PolicySection[], { change, index, english, section }: SectionInput): PolicySection[] {
  const written = section ?? (english && onlyEnglish(english));
  if (change === 'add') {
    if (list.length >= LIMITS.policySections) throw refuse('POLICY_FULL', HttpStatus.CONFLICT);
    return written ? [...list, written] : list;
  }
  const next = [...list];
  const here = list[index];
  const other = change === 'up' ? index - 1 : change === 'down' ? index + 1 : index;
  const there = list[other];
  if (!here || !there) throw refuse('POLICY_DRAFT_CHANGED', HttpStatus.CONFLICT);
  if (change === 'remove') next.splice(index, 1);
  else if (change === 'save') next[index] = written ?? here;
  else {
    next[index] = there;
    next[other] = here;
  }
  return next;
}
