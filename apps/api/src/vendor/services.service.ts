import type { Readable } from 'node:stream';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { MOST_SERVICES, type RateUnit } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { FileKeeper, type Sent } from '../listings/file-keeper.service.js';
import { GoneFilesService, undoSince } from '../listings/gone-files.service.js';
import { STILL_THERE } from '../listings/listing-files.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { heldShop } from './held-shop.js';
import { SERVICE, serviceView, type ServiceView } from './shop-work.js';

export interface ServiceInput {
  name: string;
  about: string | null;
  rate: number | null;
  unit: RateUnit | null;
}

/** "Services and rates" of a vendor (P6 "Product / service photo and rate list"; Phase 8.2). */
@Injectable()
export class ServicesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly keeper: FileKeeper,
    private readonly gone: GoneFilesService,
  ) {}

  /** In the order in which he wrote them, the same as on his page. */
  list(member: AuthMember, query: ListQuery): Promise<ListPage<ServiceView>> {
    const where = { ...STILL_THERE, shop: { userId: member.userId } };
    return this.database.run(actorOf(member), async (db) => {
      const page = await readListPage(member.role, query, 'asc', ({ where: from, ...rest }) => db.vendorService.findMany({ where: { AND: [where, from] }, ...rest, select: SERVICE }), () => db.vendorService.count({ where }));
      return { ...page, items: page.items.map((s) => serviceView(this.config.hashSecret, s)) };
    });
  }

  add(member: AuthMember, input: ServiceInput): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      const shopId = await heldShop(db, member);
      await this.room(db, shopId);
      return db.vendorService.create({ data: { ...input, shopId }, select: { id: true } });
    });
  }

  async change(member: AuthMember, id: string, input: ServiceInput): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), (db) => this.write(db, member, id, input));
  }

  /** The request body is the picture itself; the one before leaves the storage. */
  async photo(member: AuthMember, id: string, body: Sent): Promise<void> {
    mayAdd(member);
    this.keeper.fits('PHOTO', body);
    await this.database.run(actorOf(member), (db) => this.one(db, member, id));
    const { id: photoId } = await this.keeper.store('PHOTO', body as Readable);
    await this.swap(member, id, photoId).catch(async (error: unknown) => {
      await this.gone.takeAway(photoId, 'PHOTO');
      throw error;
    });
  }

  async removePhoto(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.swap(member, id, null);
  }

  /** Gone from the page at once; "Undo" brings it back, then its photo leaves the storage too. */
  async remove(member: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(member), (db) => this.write(db, member, id, { deletedAt: new Date() }));
  }

  async restore(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const shopId = await heldShop(db, member);
      const row = await db.vendorService.findFirst({ where: { id, shopId, OR: [STILL_THERE, { deletedAt: { gt: undoSince() } }] }, select: { deletedAt: true } });
      if (!row) throw refuse('SERVICE_GONE', HttpStatus.NOT_FOUND);
      if (!row.deletedAt) return;
      await this.room(db, shopId);
      await db.vendorService.update({ where: { id }, data: { deletedAt: null } });
    });
  }

  private async swap(member: AuthMember, id: string, photoId: string | null): Promise<void> {
    const before = await this.database.run(actorOf(member), async (db) => {
      // Held until the end: of two pictures at once, the one that lost leaves the storage too.
      await heldShop(db, member);
      const row = await this.one(db, member, id);
      await db.vendorService.update({ where: { id }, data: { photoId } });
      return row.photoId;
    });
    if (before) await this.gone.takeAway(before, 'PHOTO');
  }

  private async one(db: Db, member: AuthMember, id: string): Promise<{ photoId: string | null }> {
    const row = await db.vendorService.findFirst({ where: { ...STILL_THERE, id, shop: { userId: member.userId } }, select: { photoId: true } });
    if (!row) throw refuse('SERVICE_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  private async write(db: Db, member: AuthMember, id: string, data: Partial<ServiceInput> & { deletedAt?: Date }): Promise<void> {
    const { count } = await db.vendorService.updateMany({ where: { ...STILL_THERE, id, shop: { userId: member.userId } }, data });
    if (count === 0) throw refuse('SERVICE_GONE', HttpStatus.NOT_FOUND);
  }

  private async room(db: Db, shopId: string): Promise<void> {
    if ((await db.vendorService.count({ where: { ...STILL_THERE, shopId } })) >= MOST_SERVICES) throw refuse('SERVICES_FULL', HttpStatus.CONFLICT);
  }
}
