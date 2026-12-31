import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { FILE_RULES, type FileKind } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { ownerReads } from '../agreements/agreement-close.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { FileKeeper, type Sent } from './file-keeper.service.js';
import { GoneFilesService, undoSince } from './gone-files.service.js';
import { type ListingFile, listingFile, STILL_THERE } from './listing-files.js';
import { MyPlanService } from '../plans/my-plan.service.js';
import { mayAdd, refuse } from './listing-refusal.js';

/** Files one member may add in 24 hours (V5-24 abuse limits): ten properties full of photos. */
const MOST_A_DAY = 150;

/** Photos, one video and PDFs of a member's own property, while it is being written (Common p3-4, V5-24 "Files"; Phase 3.3). */
@Injectable()
export class ListingFilesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly keeper: FileKeeper,
    private readonly database: DatabaseService,
    private readonly gone: GoneFilesService,
    private readonly plan: MyPlanService,
  ) {}

  /** `sent`: Aangan adds a photo to one that is not a draft any more (Phase 9.7); `after` runs with it. */
  async add(member: AuthMember, listingId: string, { kind, name }: { kind: FileKind; name?: string }, body: Sent, sent = false, after?: (db: Db) => Promise<void>): Promise<ListingFile> {
    mayAdd(member);
    this.keeper.fits(kind, body);
    const most = await this.most(member, kind);
    await this.database.run(actorOf(member), (db) => this.room(db, member, listingId, kind, sent, most));
    const { id, ...about } = await this.keeper.store(kind, body);
    try {
      return await this.database.run(actorOf(member), async (db) => {
        // Once more: several files come at the same time.
        const last = await this.room(db, member, listingId, kind, sent, most);
        const row = await db.listingFile.create({ data: { id, listingId, ownerId: member.userId, kind, position: last + 1, name: kind === 'PDF' ? name || null : null, ...about } });
        await after?.(db);
        return listingFile(this.config.hashSecret, row);
      });
    } catch (error) {
      await this.gone.takeAway(id, kind);
      throw error;
    }
  }

  /** The photos in this order; the first one is the cover. Photos that are not named stay behind them. */
  async order(member: AuthMember, listingId: string, ids: string[]): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await this.draft(db, member, listingId);
      const photos = await db.listingFile.findMany({ where: { ...STILL_THERE, listingId, kind: 'PHOTO' }, orderBy: { position: 'asc' }, select: { id: true } });
      const have = photos.map((p) => p.id);
      const next = [...ids.filter((id) => have.includes(id)), ...have.filter((id) => !ids.includes(id))];
      await db.$executeRaw`UPDATE listing_files f SET position = n.at::int FROM unnest(${next}::uuid[]) WITH ORDINALITY AS n(id, at) WHERE f.id = n.id AND f.listing_id = ${listingId}::uuid`;
    });
  }

  /** Nobody sees it any more; it leaves the storage when "Undo" is over. */
  async remove(member: AuthMember, listingId: string, id: string): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      await this.draft(db, member, listingId);
      await db.listingFile.updateMany({ where: { ...STILL_THERE, id, listingId }, data: { deletedAt: new Date() } });
    });
  }

  /** "Undo": back in its old place. */
  async restore(member: AuthMember, listingId: string, id: string): Promise<ListingFile> {
    mayAdd(member);
    const photos = await this.plan.photos(member);
    return this.database.run(actorOf(member), async (db) => {
      await this.draft(db, member, listingId);
      const file = await db.listingFile.findFirst({ where: { id, listingId, inStorage: true, OR: [STILL_THERE, { deletedAt: { gt: undoSince() } }] } });
      if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
      if (file.deletedAt) {
        if ((await db.listingFile.count({ where: { ...STILL_THERE, listingId, kind: file.kind } })) >= (file.kind === 'PHOTO' ? photos : FILE_RULES[file.kind as FileKind].most)) throw refuse('FILES_FULL', HttpStatus.CONFLICT);
        await db.listingFile.update({ where: { id }, data: { deletedAt: null } });
      }
      return listingFile(this.config.hashSecret, file);
    });
  }

  /** At once, without "Undo": the properties of the test accounts. */
  async removeOf(actor: DbActor, of: Prisma.ListingFileWhereInput): Promise<void> {
    const files = await this.database.run(actor, async (db) => {
      const mine = { ...STILL_THERE, ...of };
      const found = await db.listingFile.findMany({ where: mine, select: { id: true, kind: true } });
      if (found.length > 0) await db.listingFile.updateMany({ where: mine, data: { deletedAt: new Date() } });
      return found;
    });
    await this.gone.take(files);
  }

  /** The member's own draft; held until the end, so two files at once cannot both take the last place. */
  private async draft(db: Db, member: AuthMember, listingId: string, sent = false): Promise<void> {
    const [listing] = await db.$queryRaw<{ status: string; byStaff: boolean }[]>`SELECT status, by_staff AS "byStaff" FROM listings WHERE id = ${listingId}::uuid AND owner_id = ${member.userId}::uuid AND deleted_at IS NULL FOR UPDATE`;
    if (!listing || (member.helper && !sent && !listing.byStaff)) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
    if (sent) {
      if (listing.status === 'DRAFT') throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      return;
    }
    if (listing.status !== 'DRAFT' || (await ownerReads(db, listingId))) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
  }

  /** Photos: the number of his plan. */
  private most = async (member: AuthMember, kind: FileKind) => (kind === 'PHOTO' ? this.plan.photos(member) : FILE_RULES[kind].most);

  /** There is room for one more of this kind; gives the last place taken. */
  private async room(db: Db, member: AuthMember, listingId: string, kind: FileKind, sent: boolean, most: number): Promise<number> {
    await this.draft(db, member, listingId, sent);
    const today = await db.listingFile.count({ where: { ownerId: member.userId, createdAt: { gt: new Date(Date.now() - 24 * 60 * 60_000) } } });
    if (today >= MOST_A_DAY) throw refuse('FILES_TOO_MANY', HttpStatus.TOO_MANY_REQUESTS);
    const { _count, _max } = await db.listingFile.aggregate({ where: { ...STILL_THERE, listingId, kind }, _count: true, _max: { position: true } });
    if (_count >= most) throw refuse('FILES_FULL', HttpStatus.CONFLICT);
    return _max.position ?? 0;
  }
}
