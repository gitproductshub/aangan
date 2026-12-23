import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { LIMITS, type PolicyDoc, policyReady, type PolicySection, type PolicyTexts, samePolicy } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PolicyService, type PolicyVersionView, publishedOn } from '../policy/policy.service.js';
import { actorOf } from './members.service.js';

/** save / remove / up / down: the section at `index`; add: a new one after the last. */
export const SECTION_CHANGES = ['save', 'add', 'remove', 'up', 'down'] as const;
export type SectionChange = (typeof SECTION_CHANGES)[number];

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
  | 'POLICY_NOT_FOUND';
const refuse = (code: PolicyErrorCode, status: HttpStatus) => new HttpException({ statusCode: status, code }, status);

const asJson = (texts: PolicyTexts) => texts as unknown as Prisma.InputJsonValue;
const asTexts = (stored: Prisma.JsonValue) => stored as unknown as PolicyTexts;

/**
 * Super Admin changes the Terms & Conditions and Privacy Policy himself (owner, 23 Dec 2026; Phase 2.2a): one draft that
 * only he sees, then a new version that never changes again. After publishing, every member agrees again (V3-2).
 */
@Injectable()
export class PolicyEditorService {
  constructor(
    private readonly database: DatabaseService,
    private readonly policy: PolicyService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  async view(admin: AuthMember): Promise<PolicyEditorView> {
    const { number, publishedOn, texts } = await this.policy.live(true);
    const draft = await this.database.run(actorOf(admin), (db) => db.policyDraft.findUnique({ where: { id: 1 } }));
    return { live: { number, publishedOn, texts }, draft: draft && { rev: draft.rev, savedAt: draft.savedAt.toISOString(), texts: asTexts(draft.texts) } };
  }

  /** One change of one section. `rev` = the draft the screen shows (0 = none yet, it starts from the live text). */
  async change(admin: AuthMember, input: { rev: number; doc: PolicyDoc; change: SectionChange; index: number; section?: PolicySection }): Promise<DraftView> {
    return this.database.run(actorOf(admin), async (db) => {
      const texts = await this.startFrom(db, input.rev);
      const list = texts[input.doc];
      const { change, index, section } = input;
      if (change === 'add') {
        if (list.length >= LIMITS.policySections) throw refuse('POLICY_FULL', HttpStatus.CONFLICT);
        if (section) list.push(section);
      } else {
        const here = list[index];
        const other = change === 'up' ? index - 1 : change === 'down' ? index + 1 : index;
        const there = list[other];
        if (!here || !there) throw refuse('POLICY_DRAFT_CHANGED', HttpStatus.CONFLICT);
        if (change === 'remove') list.splice(index, 1);
        else {
          list[index] = change === 'save' ? (section ?? here) : there;
          if (change !== 'save') list[other] = here;
        }
      }
      return this.keep(db, admin, input.rev, texts);
    });
  }

  async discard(admin: AuthMember): Promise<void> {
    await this.database.run(actorOf(admin), (db) => db.policyDraft.deleteMany({}));
  }

  /** The draft `rev` (what the preview showed) becomes the next version. */
  async publish(admin: AuthMember, rev: number): Promise<PolicyVersionView> {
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
      await db.policyVersion.create({ data: { number: next, version: `v${next}`, texts: asJson(texts), publishedAt: now, publishedBy: admin.userId } });
      await writeAudit(db, {
        actorUserId: admin.userId,
        actorRole: admin.role,
        action: 'policy.publish',
        entityType: 'policy_version',
        entityId: String(next),
        details: { from: live.number, to: next },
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

  private async startFrom(db: Db, rev: number): Promise<PolicyTexts> {
    const draft = await db.policyDraft.findUnique({ where: { id: 1 } });
    if ((draft?.rev ?? 0) !== rev) throw refuse('POLICY_DRAFT_CHANGED', HttpStatus.CONFLICT);
    return asTexts(draft ? draft.texts : (await db.policyVersion.findFirstOrThrow({ orderBy: { number: 'desc' } })).texts);
  }

  /** Saves the draft; two screens that save at the same moment: only the first one wins. */
  private async keep(db: Db, admin: AuthMember, rev: number, texts: PolicyTexts): Promise<DraftView> {
    const savedAt = new Date();
    // A new draft starts at the seconds since Nov 2023: never a number an old screen may still hold from the draft before.
    const next = rev === 0 ? Math.floor(savedAt.getTime() / 1000) - 1_700_000_000 : rev + 1;
    const data = { rev: next, texts: asJson(texts), savedAt, savedBy: admin.userId };
    const saved =
      rev === 0
        ? await db.policyDraft.createMany({ data: [{ id: 1, ...data }], skipDuplicates: true })
        : await db.policyDraft.updateMany({ where: { id: 1, rev }, data });
    if (saved.count === 0) throw refuse('POLICY_DRAFT_CHANGED', HttpStatus.CONFLICT);
    return { rev: next, savedAt: savedAt.toISOString(), texts };
  }
}
