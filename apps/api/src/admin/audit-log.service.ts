import { Inject, Injectable } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { AccountRole, Prisma } from '../generated/prisma/client.js';
import { auditActions, type AuditFact, auditFacts, type AuditGroup } from './audit-facts.js';
import { memberSearch } from '../search/member-search.js';
import { actorOf } from './members.service.js';

export interface AuditPerson {
  id: string;
  fullName: string;
  role: AccountRole;
}
export interface AuditRow {
  id: string;
  at: string;
  action: string;
  /** Who did it; null = the server by itself. */
  by: AuditPerson | null;
  /** The account it was done to, when it is somebody else's. */
  on: AuditPerson | null;
  reason: string | null;
  facts: AuditFact[];
}

/** A search looks at so many people at most (a common first name would match thousands). */
const PEOPLE = 200;

/** Super Admin > Settings > "Who changed what" (P1 Security, V5-24; Phase 2.4). Read only: the log itself never changes. */
@Injectable()
export class AuditLogService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(admin: AuthMember, input: ListQuery & { group?: AuditGroup; q?: string }): Promise<ListPage<AuditRow>> {
    return this.database.run(actorOf(admin), async (db) => {
      const where: Prisma.AuditLogWhereInput = { action: { in: auditActions(input.group) } };
      if (input.q) {
        const people = await db.user.findMany({ where: memberSearch(this.config.hashSecret, input.q), orderBy: { id: 'desc' }, take: PEOPLE, select: { id: true } });
        const ids = people.map((p) => p.id);
        where.OR = [{ actorUserId: { in: ids } }, { entityType: 'user', entityId: { in: ids } }];
      }
      const page = await readListPage(
        admin.role,
        input,
        'desc',
        (args) => db.auditLog.findMany({ ...args, where: { AND: [where, args.where] } }),
        () => db.auditLog.count({ where }),
      );
      const onOf = (row: (typeof page.items)[number]) => (row.entityType === 'user' && row.entityId !== row.actorUserId ? row.entityId : null);
      const ids = new Set(page.items.flatMap((row) => [row.actorUserId, onOf(row)]).filter((id) => id !== null));
      const found = await db.user.findMany({ where: { id: { in: [...ids] } }, select: { id: true, fullName: true, role: true } });
      const people = new Map<string | null, AuditPerson>(found.map((p) => [p.id, p]));
      return {
        ...page,
        items: page.items.map((row) => {
          const reason = (row.details as { reason?: unknown } | null)?.reason;
          return {
            id: row.id,
            at: row.createdAt.toISOString(),
            action: row.action,
            by: people.get(row.actorUserId) ?? null,
            on: people.get(onOf(row)) ?? null,
            reason: typeof reason === 'string' ? reason : null,
            facts: auditFacts(row.action, row.details),
          };
        }),
      };
    });
  }
}
