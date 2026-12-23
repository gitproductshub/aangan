import { HttpStatus, Injectable } from '@nestjs/common';
import type { ListKind } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { ListEntry, Prisma } from '../generated/prisma/client.js';
import { actorOf, refuse } from './members.service.js';

export interface EntryNames {
  en: string;
  /** Empty = the English name is shown. */
  hi?: string;
  gu?: string;
}
export interface ListEntryView {
  id: string;
  kind: ListKind;
  en: string;
  hi: string | null;
  gu: string | null;
  /** false = taken out: not offered in new forms; what already uses it keeps its name. */
  shown: boolean;
  /** Cities: how many areas. */
  areas: number;
}

/** The lists of Super Admin (P1 Master data, V3-1; Phase 2.6): property types, vendor categories, cities and their areas. */
@Injectable()
export class ListsService {
  constructor(private readonly database: DatabaseService) {}

  async list(admin: AuthMember, input: ListQuery & { kind: ListKind; parentId?: string }): Promise<ListPage<ListEntryView>> {
    const where = { kind: input.kind, parentId: input.kind === 'AREA' ? (input.parentId ?? null) : null };
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(
        admin.role,
        input,
        'asc',
        ({ where: from, ...rest }) => db.listEntry.findMany({ where: { AND: [where, from] }, ...rest, include: { _count: { select: { areas: true } } } }),
        () => db.listEntry.count({ where }),
      );
      return { ...page, items: page.items.map(({ _count, ...e }) => view(e, _count.areas)) };
    });
  }

  async one(admin: AuthMember, id: string): Promise<ListEntryView> {
    return this.database.run(actorOf(admin), async (db) => {
      const e = await db.listEntry.findUnique({ where: { id }, include: { _count: { select: { areas: true } } } });
      if (!e) throw refuse('LIST_ENTRY_GONE', HttpStatus.NOT_FOUND);
      return view(e, e._count.areas);
    });
  }

  async add(admin: AuthMember, input: EntryNames & { kind: ListKind; parentId?: string }): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const parentId = input.kind === 'AREA' ? input.parentId : undefined;
      if (input.kind === 'AREA' && (!parentId || !(await db.listEntry.findFirst({ where: { id: parentId, kind: 'CITY' }, select: { id: true } })))) {
        throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
      }
      await this.nameFree(db, input.kind, parentId ?? null, input.en);
      const entry = await db.listEntry.create({ data: { kind: input.kind, parentId, ...names(input) } });
      await this.log(db, admin, 'list.add', entry, { to: entry.nameEn });
    });
  }

  async rename(admin: AuthMember, id: string, input: EntryNames): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const old = await this.entry(db, id);
      await this.nameFree(db, old.kind as ListKind, old.parentId, input.en, id);
      await db.listEntry.update({ where: { id }, data: names(input) });
      await this.log(db, admin, 'list.change', old, { from: old.nameEn, to: input.en });
    });
  }

  /** "Hataana": taken out of new forms, never deleted, so nothing that uses it breaks; and back again. */
  async show(admin: AuthMember, id: string, shown: boolean): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const done = await db.listEntry.updateMany({ where: { id, hiddenAt: shown ? { not: null } : null }, data: { hiddenAt: shown ? null : new Date() } });
      if (done.count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      const entry = await this.entry(db, id);
      await this.log(db, admin, shown ? 'list.back' : 'list.remove', entry, { to: entry.nameEn });
    });
  }

  private async entry(db: Db, id: string): Promise<ListEntry> {
    const entry = await db.listEntry.findUnique({ where: { id } });
    if (!entry) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
    return entry;
  }

  private log(db: Db, admin: AuthMember, action: 'list.add' | 'list.change' | 'list.remove' | 'list.back', entry: ListEntry, details: Prisma.InputJsonObject): Promise<void> {
    return writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action, entityType: 'list_entry', entityId: entry.id, details: { ...details, kind: entry.kind } });
  }

  /** One change at a time, so two never add the same name (the database refuses it too). */
  private async nameFree(db: Db, kind: ListKind, parentId: string | null, en: string, self?: string): Promise<void> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('list-entry', 0))`;
    const same = await db.listEntry.findFirst({ where: { kind, parentId, nameEn: { equals: en, mode: 'insensitive' }, id: { not: self } }, select: { id: true } });
    if (same) throw refuse('LIST_NAME_USED', HttpStatus.CONFLICT);
  }
}

const names = (n: EntryNames) => ({ nameEn: n.en, nameHi: n.hi || null, nameGu: n.gu || null });
const view = (e: ListEntry, areas: number): ListEntryView => ({ id: e.id, kind: e.kind as ListKind, en: e.nameEn, hi: e.nameHi, gu: e.nameGu, shown: e.hiddenAt === null, areas });
