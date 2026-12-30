import { HttpStatus, Injectable } from '@nestjs/common';
import type { ReviewState } from '@aangan/validation';
import { withTests } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService } from '../database/database.service.js';
import { refuse } from '../listings/listing-refusal.js';

export interface ReviewLine {
  id: string;
  words: string;
  state: ReviewState;
  at: string;
  stars: number;
  shop: { memberId: string; name: string };
  /** In full: only Super Admin reads this. */
  from: { memberId: string; name: string };
  /** Why it is not shown. */
  reason: string | null;
}
export type ReviewNumbers = Record<ReviewState, number>;

/** "Reviews moderation" (P1; Phase 10.10): own words of customers about a shop. Nobody reads them before Super Admin says yes. */
@Injectable()
export class ReviewsService {
  constructor(private readonly database: DatabaseService) {}

  list(admin: AuthMember, state: ReviewState, test: boolean, page: ListQuery, only?: string): Promise<ListPage<ReviewLine>> {
    const where = { ...(only && { id: only }), wordsState: state, takenOutAt: null, isTest: test };
    return this.database.run(withTests(admin), async (db) => {
      const read = await readListPage(
        admin.role,
        page,
        // Who waits longest comes first; what is decided, newest first.
        state === 'WAITING' ? 'asc' : 'desc',
        ({ where: from, ...rest }) =>
          db.rating.findMany({
            where: { AND: [where, from] },
            ...rest,
            select: { id: true, words: true, wordsState: true, wordsAt: true, wordsReason: true, stars: true, toId: true, fromId: true, from: { select: { fullName: true } }, to: { select: { fullName: true, vendorShop: { select: { name: true } } } } },
          }),
        () => db.rating.count({ where }),
      );
      return {
        ...read,
        items: read.items.map((r) => ({
          id: r.id,
          words: r.words!,
          state: r.wordsState as ReviewState,
          at: r.wordsAt!.toISOString(),
          stars: r.stars,
          shop: { memberId: r.toId, name: r.to.vendorShop?.name ?? r.to.fullName ?? '' },
          from: { memberId: r.fromId, name: r.from.fullName ?? '' },
          reason: r.wordsReason,
        })),
      };
    });
  }

  numbers(admin: AuthMember, test: boolean): Promise<ReviewNumbers> {
    return this.database.run(withTests(admin), async (db) => {
      const rows = await db.rating.groupBy({ by: ['wordsState'], where: { wordsState: { not: null }, takenOutAt: null, isTest: test }, _count: true });
      const n = (state: ReviewState) => rows.find((r) => r.wordsState === state)?._count ?? 0;
      return { WAITING: n('WAITING'), SHOWN: n('SHOWN'), REFUSED: n('REFUSED') };
    });
  }

  /** `words`: what he read. The customer may have written something else meanwhile; that one nobody has looked at. */
  async decide(admin: AuthMember, id: string, words: string, reason: string | null): Promise<void> {
    const [to, action]: [ReviewState, AuditAction] = reason === null ? ['SHOWN', 'review.show'] : ['REFUSED', 'review.refuse'];
    await this.database.run(withTests(admin), async (db) => {
      const { count } = await db.rating.updateMany({ where: { id, words, wordsState: { not: to }, takenOutAt: null }, data: { wordsState: to, wordsReason: reason } });
      if (count === 0) throw refuse('REVIEW_CHANGED', HttpStatus.CONFLICT);
      const row = await db.rating.findUniqueOrThrow({ where: { id }, select: { fromId: true, to: { select: { vendorShop: { select: { name: true } } } } } });
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action, entityType: 'user', entityId: row.fromId, details: { reviewId: id, shop: row.to.vendorShop?.name ?? null, ...(reason ? { reason } : {}) } });
    });
  }
}
