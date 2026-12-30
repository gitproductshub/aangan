import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService } from '../database/database.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { type Alert, onAlert } from '../monitoring/alerts.js';
import { netOf } from '../rate-limit/client-ip.js';
import { GateService } from './gate.service.js';

export interface AlertRow {
  id: string;
  kind: string;
  ip: string | null;
  /** The connection is blocked now. */
  blocked: boolean;
  member: { id: string; fullName: string; role: AccountRole } | null;
  company: string | null;
  number: number | null;
  at: string;
  lastAt: string;
  seen: boolean;
}

/** Alerts of Super Admin (V5-24 "Nigrani"; Phase 10.4). The database keeps them, tells every Super Admin once and joins what repeats (app_raise_alert). */
@Injectable()
export class AlertsService implements OnModuleDestroy {
  private readonly logger = new Logger('Alerts');
  private readonly stop = onAlert((alert) => void this.raise(alert));

  constructor(
    private readonly database: DatabaseService,
    private readonly gate: GateService,
  ) {}

  onModuleDestroy(): void {
    this.stop();
  }

  private async raise({ kind, ip, userId, company, number }: Alert): Promise<void> {
    await this.database
      .run({ kind: 'system', reason: 'alert' }, (db) => db.$queryRaw`SELECT app_raise_alert(${kind}, ${ip ?? null}, ${userId ?? null}::uuid, ${company ?? null}, ${number ?? null}::int)`)
      .catch(() => this.logger.warn('an alert could not be kept'));
  }

  async list(admin: AuthMember, input: ListQuery & { id?: string }): Promise<ListPage<AlertRow>> {
    return this.database.run({ kind: 'member', userId: admin.userId, role: admin.role }, async (db) => {
      const where = input.id ? { id: input.id } : {};
      const page = await readListPage(
        admin.role,
        input,
        'desc',
        (args) => db.alert.findMany({ ...args, where: { AND: [where, args.where] }, include: { user: { select: { id: true, fullName: true, role: true } } } }),
        () => db.alert.count({ where }),
      );
      const items = page.items.map((a) => ({ id: a.id, kind: a.kind, ip: a.ip, blocked: a.ip !== null && this.gate.isBlocked(netOf(a.ip)), member: a.user, company: a.company, number: a.number, at: a.createdAt.toISOString(), lastAt: a.lastAt.toISOString(), seen: a.seenAt !== null }));
      return { ...page, items };
    });
  }

  waiting(admin: AuthMember): Promise<number> {
    return this.database.run({ kind: 'member', userId: admin.userId, role: admin.role }, (db) => db.alert.count({ where: { seenAt: null } }));
  }

  /** One, or all of them. */
  async seen(admin: AuthMember, id?: string): Promise<void> {
    await this.database.run({ kind: 'member', userId: admin.userId, role: admin.role }, (db) => db.alert.updateMany({ where: { seenAt: null, ...(id ? { id } : {}) }, data: { seenAt: new Date() } }));
  }
}
