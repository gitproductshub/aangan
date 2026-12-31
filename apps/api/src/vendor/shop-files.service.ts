import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { SHOP_FILES, type ShopFileKind } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { FileKeeper, type Sent } from '../listings/file-keeper.service.js';
import { GoneFilesService, undoSince } from '../listings/gone-files.service.js';
import { STILL_THERE } from '../listings/listing-files.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { heldShop } from './held-shop.js';
import { MyPlanService } from '../plans/my-plan.service.js';
import { shopFile, type ShopFileView } from './shop-work.js';

/** Files one shop may add in 24 hours (V5-24 abuse limits). */
const MOST_A_DAY = 100;

/** "Old work" of a vendor (P6 Portfolio: photos and videos; Phase 8.2). Checked, cleaned and stored like those of a property. */
@Injectable()
export class ShopFilesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly keeper: FileKeeper,
    private readonly gone: GoneFilesService,
    private readonly plan: MyPlanService,
  ) {}

  async list(member: AuthMember): Promise<{ files: ShopFileView[]; videoMinutes: number; photos: number }> {
    const rows = await this.database.run(actorOf(member), (db) => db.vendorFile.findMany({ where: { ...STILL_THERE, shop: { userId: member.userId } }, orderBy: [{ kind: 'asc' }, { position: 'asc' }, { id: 'asc' }] }));
    const { videoMinutes, photos = SHOP_FILES.PHOTO.most } = await this.plan.limits(member);
    return { files: rows.map((f) => shopFile(this.config.hashSecret, f)), videoMinutes, photos: photos! };
  }

  async add(member: AuthMember, kind: ShopFileKind, body: Sent): Promise<ShopFileView> {
    mayAdd(member);
    const { as } = SHOP_FILES[kind];
    this.keeper.fits(as, body);
    const photos = await this.plan.photos(member, 'shop');
    await this.database.run(actorOf(member), async (db) => this.room(db, await heldShop(db, member), kind, photos));
    const { id, ...about } = await this.keeper.store(as, body);
    try {
      return await this.database.run(actorOf(member), async (db) => {
        const shopId = await heldShop(db, member);
        // Once more: several files come at the same time.
        const last = await this.room(db, shopId, kind, photos);
        return shopFile(this.config.hashSecret, await db.vendorFile.create({ data: { id, shopId, kind, position: last + 1, ...about } }));
      });
    } catch (error) {
      await this.gone.takeAway(id, as);
      throw error;
    }
  }

  /** The pictures (or videos) in this order; those that are not named stay behind them. */
  async order(member: AuthMember, ids: string[]): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const shopId = await heldShop(db, member);
      const first = await db.vendorFile.findFirst({ where: { ...STILL_THERE, shopId, id: { in: ids } }, select: { kind: true } });
      if (!first) return;
      const have = (await db.vendorFile.findMany({ where: { ...STILL_THERE, shopId, kind: first.kind }, orderBy: { position: 'asc' }, select: { id: true } })).map((f) => f.id);
      const next = [...ids.filter((id) => have.includes(id)), ...have.filter((id) => !ids.includes(id))];
      await db.$executeRaw`UPDATE vendor_files f SET position = n.at::int FROM unnest(${next}::uuid[]) WITH ORDINALITY AS n(id, at) WHERE f.id = n.id AND f.shop_id = ${shopId}::uuid`;
    });
  }

  /** Nobody sees it any more; it leaves the storage when "Undo" is over. */
  async remove(member: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(member), (db) => db.vendorFile.updateMany({ where: { ...STILL_THERE, id, shop: { userId: member.userId } }, data: { deletedAt: new Date() } }));
  }

  /** "Undo": back in its old place. */
  async restore(member: AuthMember, id: string): Promise<ShopFileView> {
    mayAdd(member);
    const photos = await this.plan.photos(member, 'shop');
    return this.database.run(actorOf(member), async (db) => {
      const shopId = await heldShop(db, member);
      const file = await db.vendorFile.findFirst({ where: { id, shopId, inStorage: true, OR: [STILL_THERE, { deletedAt: { gt: undoSince() } }] } });
      if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
      if (file.deletedAt) {
        await this.full(db, shopId, file.kind as ShopFileKind, photos);
        await db.vendorFile.update({ where: { id }, data: { deletedAt: null } });
      }
      return shopFile(this.config.hashSecret, file);
    });
  }

  /** There is room for one more of this kind; gives the last place taken. */
  private async room(db: Db, shopId: string, kind: ShopFileKind, photos: number): Promise<number> {
    if ((await db.vendorFile.count({ where: { shopId, createdAt: { gt: new Date(Date.now() - 24 * 60 * 60_000) } } })) >= MOST_A_DAY) throw refuse('FILES_TOO_MANY', HttpStatus.TOO_MANY_REQUESTS);
    return this.full(db, shopId, kind, photos);
  }

  /** `photos`: the number of the plan. */
  private async full(db: Db, shopId: string, kind: ShopFileKind, photos: number): Promise<number> {
    const { _count, _max } = await db.vendorFile.aggregate({ where: { ...STILL_THERE, shopId, kind }, _count: true, _max: { position: true } });
    if (_count >= (kind === 'PHOTO' ? photos : SHOP_FILES[kind].most)) throw refuse('FILES_FULL', HttpStatus.CONFLICT);
    return _max.position ?? 0;
  }
}
