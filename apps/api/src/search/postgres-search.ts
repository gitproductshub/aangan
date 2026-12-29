import { Inject, Injectable } from '@nestjs/common';
import { cleanInviteInput, cleanRera, type ListKind } from '@aangan/validation';
import { inviteRow } from '../admin/demo.service.js';
import { actorOf, MEMBER_ROLES, ROW, view } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, type ListRead, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AdminListingsService } from '../listings/admin-listings.service.js';
import { memberSearch } from './member-search.js';
import { type SearchHits, type SearchKind, SearchService } from './search.service.js';

/** Fewer letters of a RERA number or a code would match nearly all of them. */
const CODE_LETTERS = 4;

/** Runs as the person who searches: row-level security decides again what may be found. */
@Injectable()
export class PostgresSearch extends SearchService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly listings: AdminListingsService,
  ) {
    super();
  }

  counts(by: AuthMember, q: string): Promise<Record<SearchKind, number>> {
    return this.database.run(actorOf(by), async (db) => ({
      members: await db.user.count({ where: this.members(q) }),
      listings: await db.listing.count({ where: this.listings.found(q) }),
      team: await db.user.count({ where: this.team(q) }),
      invites: await db.demoInvite.count({ where: invites(q) }),
      lists: await db.listEntry.count({ where: lists(q) }),
    }));
  }

  find<K extends SearchKind>(by: AuthMember, kind: K, q: string, page: ListQuery): Promise<ListPage<SearchHits[K]>> {
    const kinds: { [P in SearchKind]: (db: Db) => Promise<ListPage<SearchHits[P]>> } = {
      members: async (db) => {
        const where = this.members(q);
        const now = new Date();
        const found = await readListPage(by.role, page, 'desc', (a) => db.user.findMany({ ...at(a), where: { AND: [where, a.where] }, select: ROW }), () => db.user.count({ where }));
        return { ...found, items: found.items.map((row) => ({ ...view(row, now), email: row.email })) };
      },
      listings: (db) => this.listings.page(db, by, page, this.listings.found(q), 'desc', new Date()),
      team: async (db) => {
        const where = this.team(q);
        const select = { id: true, fullName: true, role: true, email: true, status: true } as const;
        const found = await readListPage(by.role, page, 'desc', (a) => db.user.findMany({ ...at(a), where: { AND: [where, a.where] }, select }), () => db.user.count({ where }));
        return { ...found, items: found.items.map(({ status, ...person }) => ({ ...person, open: status === 'ACTIVE' })) };
      },
      invites: async (db) => {
        const where = invites(q);
        const found = await readListPage(by.role, page, 'desc', (a) => db.demoInvite.findMany({ ...at(a), where: { AND: [where, a.where] } }), () => db.demoInvite.count({ where }));
        return { ...found, items: found.items.map(inviteRow) };
      },
      lists: async (db) => {
        const where = lists(q);
        const found = await readListPage(by.role, page, 'asc', (a) => db.listEntry.findMany({ ...at(a), where: { AND: [where, a.where] }, include: { parent: true } }), () => db.listEntry.count({ where }));
        return {
          ...found,
          items: found.items.map((e) => ({
            id: e.id,
            kind: e.kind as ListKind,
            en: e.nameEn,
            hi: e.nameHi,
            gu: e.nameGu,
            shown: e.hiddenAt === null,
            city: e.parent ? { id: e.parent.id, en: e.parent.nameEn, hi: e.parent.nameHi, gu: e.parent.nameGu } : null,
          })),
        };
      },
    };
    return this.database.run(actorOf(by), kinds[kind]);
  }

  /** Name, email's start, full phone number, or part of a RERA number. */
  private members(q: string): Prisma.UserWhereInput {
    const rera = cleanRera(q);
    const byRera = rera.length >= CODE_LETTERS && /\d/.test(rera) ? [{ reraNumbers: { some: { kind: 'RERA', number: { contains: rera }, status: { in: ['WAITING', 'VERIFIED'] } } } }] : [];
    return { role: { in: [...MEMBER_ROLES] }, OR: [memberSearch(this.config.hashSecret, q), ...byRera] };
  }

  private readonly team = (q: string): Prisma.UserWhereInput => ({ role: { in: ['SUPER_ADMIN', 'STAFF'] }, ...memberSearch(this.config.hashSecret, q) });
}

const at = ({ orderBy, skip, take }: ListRead) => ({ orderBy, skip, take });
/** Demo invites: the note ("for whom"), or the code from its start. */
function invites(q: string): Prisma.DemoInviteWhereInput {
  const code = cleanInviteInput(q);
  return { OR: [{ note: { contains: q, mode: 'insensitive' } }, ...(code.length >= CODE_LETTERS ? [{ code: { startsWith: code } }] : [])] };
}
/** Categories, cities and areas in any of the three languages. */
const lists = (q: string): Prisma.ListEntryWhereInput => ({ OR: [{ nameEn: { contains: q, mode: 'insensitive' } }, { nameHi: { contains: q } }, { nameGu: { contains: q } }] });
