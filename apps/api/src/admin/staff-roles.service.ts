import { HttpStatus, Injectable } from '@nestjs/common';
import type { StaffRight, StaffScope } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { writeAudit } from '../audit/audit.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { actorOf, refuse } from './members.service.js';
import { STAFF_ROLE_DEFAULTS, type StaffRoleStandard } from './staff-role-defaults.js';

export interface StaffRoleInput {
  name: string;
  scope: StaffScope;
  rights: StaffRight[];
}
export interface StaffRoleView extends StaffRoleInput {
  id: string;
  /** One of the roles of the PDF: the screen says its name in every language, and the name stays. */
  key: string | null;
  /** Staff accounts with this role. */
  people: number;
  /** How Aangan came with this role; null = a role Super Admin made. */
  standard: StaffRoleStandard | null;
}

/** Staff roles and their rights (P1 RBAC, Phase 2.5): the 7 roles of the PDF and the ones Super Admin makes. */
@Injectable()
export class StaffRolesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly live: LiveEvents,
  ) {}

  async list(admin: AuthMember): Promise<StaffRoleView[]> {
    return this.database.run(actorOf(admin), async (db) => {
      const roles = await db.staffRole.findMany({ orderBy: { id: 'asc' }, include: { _count: { select: { people: true } } } });
      return roles.map((r) => ({ id: r.id, key: r.key, name: r.name, scope: r.scope as StaffScope, rights: r.rights as StaffRight[], people: r._count.people, standard: STAFF_ROLE_DEFAULTS[r.key ?? ''] ?? null }));
    });
  }

  async create(admin: AuthMember, input: StaffRoleInput): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      await this.nameFree(db, input.name);
      const role = await db.staffRole.create({ data: input, select: { id: true } });
      await writeAudit(db, this.entry(admin, 'staff_role.new', role.id, { to: { ...input } }));
    });
  }

  /** The people with this role get the new rights at once. */
  async change(admin: AuthMember, id: string, input: StaffRoleInput): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const people = await this.database.run(actorOf(admin), async (db) => {
      const old = await db.staffRole.findUnique({ where: { id } });
      if (!old) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      const next = { ...input, name: old.key ? old.name : input.name };
      await this.nameFree(db, next.name, id);
      await db.staffRole.update({ where: { id }, data: next });
      const named = (r: { scope: string; rights: string[]; name: string }) => ({ name: old.key ?? r.name, scope: r.scope, rights: r.rights });
      await writeAudit(db, this.entry(admin, 'staff_role.change', id, { from: named(old), to: named(next) }));
      return db.user.findMany({ where: { staffRoleId: id }, select: { id: true } });
    });
    for (const person of people) this.live.tell(person.id, 'account');
  }

  private entry(admin: AuthMember, action: 'staff_role.new' | 'staff_role.change', id: string, details: Prisma.InputJsonObject) {
    return { actorUserId: admin.userId, actorRole: admin.role, action, entityType: 'staff_role', entityId: id, details };
  }

  /** One role at a time, so two of them never get the same name (the database refuses it too). */
  private async nameFree(db: Db, name: string, self?: string): Promise<void> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('staff-role', 0))`;
    const same = await db.staffRole.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, id: { not: self } }, select: { id: true } });
    if (same) throw refuse('STAFF_ROLE_NAME_USED', HttpStatus.CONFLICT);
  }
}
