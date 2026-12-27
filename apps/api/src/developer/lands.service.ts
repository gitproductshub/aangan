import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { LAND, type LandFields } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { askedWords, searchKeys } from '../common/search-keys.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { undoSince } from '../listings/gone-files.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';

export interface LandLine extends LandFields {
  id: string;
  at: string;
}

const KEY = 'land-bank';
/** As it stands in the database: no readable word, and found by its name, place, address and survey numbers. */
export const sealedLand = (secret: string, land: LandFields) => ({
  detailsEncrypted: encryptText(secret, KEY, JSON.stringify(land)),
  searchKeys: [...new Set([land.name, land.place, land.address ?? '', ...(land.surveys ?? '').split(',')].flatMap((words) => searchKeys(secret, words, null)))],
});
const line = (secret: string, row: { id: string; detailsEncrypted: string; createdAt: Date }): LandLine => ({
  ...(JSON.parse(decryptText(secret, KEY, row.detailsEncrypted) ?? 'null') as LandFields),
  id: row.id,
  at: row.createdAt.toISOString(),
});
/** The database shows only his own; here once more, and without what he deleted. */
const own = (member: AuthMember) => ({ company: { ownerId: member.userId }, deletedAt: null });

/** The land bank of a developer (P3 Company; Phase 7.2): his own record, for nobody but him; Super Admin can look at it. */
@Injectable()
export class LandsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(member: AuthMember, q: string | undefined, page: ListQuery): Promise<ListPage<LandLine>> {
    mayAdd(member);
    const keys = q ? askedWords(this.config.hashSecret, q) : [];
    // Asked for something that has no word in it ("/"): nothing is found, not everything.
    return this.page(member, { ...own(member), ...(q ? (keys.length > 0 ? { searchKeys: { hasEvery: keys } } : { id: { in: [] } }) : {}) }, page);
  }

  /** The land of one developer, for Super Admin. */
  ofMember(admin: AuthMember, ownerId: string, page: ListQuery): Promise<ListPage<LandLine>> {
    return this.page(admin, { company: { ownerId }, deletedAt: null }, page);
  }

  async one(member: AuthMember, id: string): Promise<LandLine> {
    mayAdd(member);
    const row = await this.database.run(actorOf(member), (db) => db.land.findFirst({ where: { id, ...own(member) } }));
    if (!row) throw refuse('LAND_GONE', HttpStatus.NOT_FOUND);
    return line(this.config.hashSecret, row);
  }

  async add(member: AuthMember, land: LandFields): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      // Before he wrote anything about his company; the row is held, so that two at once are counted one after the other.
      const { id: companyId } = await db.company.upsert({ where: { ownerId: member.userId }, create: { ownerId: member.userId }, update: { updatedAt: new Date() }, select: { id: true } });
      if ((await db.land.count({ where: own(member) })) >= LAND.lands) throw refuse('LANDS_FULL', HttpStatus.CONFLICT);
      return db.land.create({ data: { companyId, ...sealedLand(this.config.hashSecret, land) }, select: { id: true } });
    });
  }

  async change(member: AuthMember, id: string, land: LandFields): Promise<void> {
    await this.changed(member, { id, ...own(member) }, sealedLand(this.config.hashSecret, land));
  }

  async remove(member: AuthMember, id: string): Promise<void> {
    await this.changed(member, { id, ...own(member) }, { deletedAt: new Date() });
  }

  async restore(member: AuthMember, id: string): Promise<void> {
    await this.changed(member, { id, ...own(member), deletedAt: { gte: undoSince() } }, { deletedAt: null });
  }

  private page(member: AuthMember, where: Prisma.LandWhereInput, page: ListQuery): Promise<ListPage<LandLine>> {
    return this.database.run(actorOf(member), async (db: Db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.land.findMany({ where: { AND: [where, from] }, ...rest }), () => db.land.count({ where }));
      return { ...found, items: found.items.map((row) => line(this.config.hashSecret, row)) };
    });
  }

  private async changed(member: AuthMember, where: Prisma.LandWhereInput, data: Prisma.LandUncheckedUpdateManyInput): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(actorOf(member), (db) => db.land.updateMany({ where, data }));
    if (count === 0) throw refuse('LAND_GONE', HttpStatus.NOT_FOUND);
  }
}
