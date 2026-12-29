import { Injectable } from '@nestjs/common';
import { FOLLOW_LISTS, type FollowList, type TalkResult } from '@aangan/validation';
import { actorOf, ROW } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService } from '../database/database.service.js';
import { type CareLine, CareService, type TalkKind } from './care.service.js';

export interface FollowLine extends CareLine {
  demoEndsAt: string | null;
  /** How the last call went. */
  last: { kind: TalkKind; result: TalkResult; at: string; againOn: string | null } | null;
  /** Of a new builder or broker: what he did already. */
  steps: { profile: boolean; first: boolean; rera: boolean } | null;
}

/** The follow-up list (P7 "Member se baat"; Phase 9.9). Who stands in it is decided by the database (app_follow_up), from what is there: nothing is planned by hand. */
@Injectable()
export class FollowUpService {
  constructor(
    private readonly database: DatabaseService,
    private readonly care: CareService,
  ) {}

  numbers(by: AuthMember): Promise<Record<FollowList, number>> {
    return this.database.run(actorOf(by), async (db) => {
      const rows = await db.$queryRaw<{ list: FollowList; n: number }[]>`SELECT l.list, (SELECT count(*)::int FROM app_follow_up(l.list, false)) AS n FROM unnest(${[...FOLLOW_LISTS]}::text[]) AS l(list)`;
      return Object.fromEntries(FOLLOW_LISTS.map((list) => [list, rows.find((r) => r.list === list)?.n ?? 0])) as Record<FollowList, number>;
    });
  }

  list(by: AuthMember, list: FollowList, everybody: boolean, page: ListQuery): Promise<ListPage<FollowLine>> {
    const now = new Date();
    return this.database.run(actorOf(by), async (db) => {
      const ids = (await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM app_follow_up(${list}, ${everybody})`).map((r) => r.id);
      const found = await readListPage(
        by.role,
        page,
        'desc',
        ({ where: from, ...rest }) => db.user.findMany({ where: { AND: [{ id: { in: ids } }, from] }, ...rest, select: { ...ROW, phoneEncrypted: true, talks: { where: { kind: { not: 'NOTE' } }, orderBy: { id: 'desc' }, take: 1 } } }),
        async () => ids.length,
      );
      const here = found.items.map((r) => r.id);
      const facts = await this.care.facts(db, here);
      const steps = list === 'NEW' && here.length > 0 ? await db.$queryRaw<{ id: string; profile: boolean; first: boolean; rera: boolean }[]>`SELECT id::text, profile, first, rera FROM app_start_steps(${here}::uuid[])` : [];
      return {
        ...found,
        items: found.items.map(({ talks: [talk], ...row }) => {
          const done = steps.find((s) => s.id === row.id);
          return {
            ...this.care.line(by, row, facts.get(row.id), now),
            demoEndsAt: row.demoEndsAt?.toISOString() ?? null,
            last: talk ? { kind: talk.kind as TalkKind, result: talk.result as TalkResult, at: talk.createdAt.toISOString(), againOn: talk.againOn?.toISOString().slice(0, 10) ?? null } : null,
            steps: done ? { profile: done.profile, first: done.first, rera: done.rera } : null,
          };
        }),
      };
    });
  }
}
