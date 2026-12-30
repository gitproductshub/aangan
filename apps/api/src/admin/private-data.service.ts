import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService } from '../database/database.service.js';
import { LiveEvents } from '../live/live-events.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';
import { actorOf } from './members.service.js';

/** Which brokers: nobody (off), every one, or only these. */
export type PrivateChoice = { on: boolean; all: boolean; ids: string[] };
export interface PrivateData {
  on: boolean;
  all: boolean;
  brokers: { id: string; name: string; city: string | null }[];
}
/** One opening: who, whose, when and why. */
export interface PrivateLook {
  id: string;
  at: string;
  by: string;
  broker: { id: string; name: string };
  reason: string;
}
export const MOST_CHOSEN = 100;
const OFF: PrivateChoice = { on: false, all: false, ids: [] };
const read = (stored: unknown): PrivateChoice | null => {
  const s = stored as Partial<PrivateChoice> | null;
  if (typeof s !== 'object' || s === null || typeof s.on !== 'boolean') return null;
  return s.on ? { on: true, all: s.all === true, ids: s.all === true ? [] : (Array.isArray(s.ids) ? s.ids : []).filter((id) => typeof id === 'string') } : OFF;
};

/**
 * Aangan control > "Broker private data" (V3-10; Phase 10.8): off from the start. The database asks the stored choice at every row of a private look
 * (`app_private_open`), and ends the running ones when it is switched off (trigger `private_looks_over`).
 */
@Injectable()
export class PrivateDataService {
  private readonly setting: SuperAdminSetting<PrivateChoice>;

  constructor(
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly live: LiveEvents,
  ) {
    this.setting = new SuperAdminSetting(database, 'broker.private', read, 'broker.private.change');
  }

  async view(admin: AuthMember): Promise<PrivateData> {
    const { on, all, ids } = (await this.setting.read()) ?? OFF;
    const found = ids.length === 0 ? [] : await this.database.run(actorOf(admin), (db) => db.user.findMany({ where: { id: { in: ids } }, orderBy: [{ fullName: 'asc' }, { id: 'asc' }], select: { id: true, fullName: true, city: true } }));
    return { on, all, brokers: found.map((u) => ({ id: u.id, name: u.fullName, city: u.city })) };
  }

  async change(admin: AuthMember, wanted: PrivateChoice, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const next = read({ ...wanted, ids: [...new Set(wanted.ids)].sort() }) ?? OFF;
    if (next.on && !next.all) {
      const known = next.ids.length === 0 ? 0 : await this.database.run(actorOf(admin), (db) => db.user.count({ where: { id: { in: next.ids }, role: 'BROKER', status: { not: 'CLOSED' } } }));
      // On for nobody, or for somebody who is no broker: that is a mistake.
      if (known === 0 || known !== next.ids.length) throw new HttpException({ statusCode: HttpStatus.BAD_REQUEST, code: 'PRIVATE_NOBODY' }, HttpStatus.BAD_REQUEST);
    }
    const before = (await this.setting.read()) ?? OFF;
    await this.setting.change(by, next, before);
    // A look that was open is over now: the screens ask who they are.
    this.live.tellAll('notices');
  }

  /** "Kisne, kab, kiska data dekha": the newest first; nobody can change it. */
  looks(admin: AuthMember, page: ListQuery): Promise<ListPage<PrivateLook>> {
    const where = { action: 'member.look_private' };
    return this.database.run(actorOf(admin), async (db) => {
      const found = await readListPage(admin.role, page, 'desc', (args) => db.auditLog.findMany({ ...args, where: { AND: [where, args.where] } }), () => db.auditLog.count({ where }));
      const people = await db.user.findMany({ where: { id: { in: [...new Set(found.items.flatMap((l) => [l.actorUserId ?? '', l.entityId ?? '']))].filter(Boolean) } }, select: { id: true, fullName: true } });
      const name = new Map(people.map((p) => [p.id, p.fullName]));
      return { ...found, items: found.items.map((l) => ({ id: l.id, at: l.createdAt.toISOString(), by: name.get(l.actorUserId ?? '') ?? '', broker: { id: l.entityId ?? '', name: name.get(l.entityId ?? '') ?? '' }, reason: String((l.details as { reason?: unknown } | null)?.reason ?? '') })) };
    });
  }
}
