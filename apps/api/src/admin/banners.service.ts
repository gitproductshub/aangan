import type { Readable } from 'node:stream';
import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { type BannerKind, LIMITS } from '@aangan/validation';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { FileKeeper } from '../listings/file-keeper.service.js';
import { GoneFilesService, undoSince } from '../listings/gone-files.service.js';
import { refuse } from '../listings/listing-refusal.js';
import { actorOf } from './members.service.js';

export interface BannerInput {
  kind: BannerKind;
  title: string;
  line: string | null;
  by: string | null;
  place: string | null;
  price: string | null;
  link: string;
}
export interface BannerView extends BannerInput {
  id: string;
  /** A link that works for an hour or two; null = without it the banner is not on the website. */
  photo: string | null;
  shown: boolean;
}
const ORDER = [{ position: 'asc' }, { id: 'asc' }] as const;

/** Super Admin > Banner (P1 Banner; owner, 28/12/2026; Phase 7.11): the ads on top of the public Home. Those that members pay for: places/ads.service.ts. */
@Injectable()
export class BannersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly keeper: FileKeeper,
    private readonly gone: GoneFilesService,
  ) {}

  /** In the order of the website; never more than a few. */
  async list(admin: AuthMember): Promise<BannerView[]> {
    const rows = await this.database.run(actorOf(admin), (db) => db.siteBanner.findMany({ where: { ownerId: null, deletedAt: null }, orderBy: [...ORDER], take: LIMITS.banners }));
    return rows.map(({ id, kind, title, line, byName, place, price, link, photoId, shown }) => ({ id, kind: kind as BannerKind, title, line, by: byName, place, price, link, shown, photo: photoId && fileLink(this.config.hashSecret, photoId, 'small') }));
  }

  /** A new one stands at the end and is off: the photo comes after it. */
  add(admin: AuthMember, { by, ...input }: BannerInput): Promise<{ id: string }> {
    return this.database.run(actorOf(admin), async (db) => {
      const all = await this.held(db);
      if (all.length >= LIMITS.banners) throw refuse('BANNERS_FULL', HttpStatus.CONFLICT);
      const { id } = await db.siteBanner.create({ data: { ...input, byName: by, position: (all.at(-1)?.position ?? 0) + 1 }, select: { id: true } });
      await this.log(db, admin, 'banner.add', id, input.title);
      return { id };
    });
  }

  async change(admin: AuthMember, id: string, { by, ...input }: BannerInput): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const { title } = await this.one(db, id);
      await db.siteBanner.update({ where: { id }, data: { ...input, byName: by } });
      await this.log(db, admin, 'banner.change', id, input.title, title);
    });
  }

  /** The request body is the picture itself; the one before leaves the storage. */
  async photo(admin: AuthMember, id: string, body: Readable): Promise<void> {
    await this.database.run(actorOf(admin), (db) => this.one(db, id));
    const photoId = await this.keeper.keepPicture(body, 'AD');
    const before = await this.database
      .run(actorOf(admin), async (db) => {
        const all = await this.held(db);
        const row = all.find((b) => b.id === id);
        if (!row) throw new NotFoundException();
        await db.siteBanner.update({ where: { id }, data: { photoId } });
        await this.log(db, admin, 'banner.photo', id, row.title);
        return row.photoId;
      })
      .catch(async (error: unknown) => {
        await this.gone.takeAway(photoId, 'PHOTO');
        throw error;
      });
    if (before) await this.gone.takeAway(before, 'PHOTO');
  }

  async show(admin: AuthMember, id: string, shown: boolean): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const row = await this.one(db, id);
      if (shown && !row.photoId) throw refuse('BANNER_NO_PHOTO', HttpStatus.CONFLICT);
      if (row.shown === shown) return;
      await db.siteBanner.update({ where: { id }, data: { shown } });
      await this.log(db, admin, shown ? 'banner.on' : 'banner.off', id, row.title);
    });
  }

  /** All of them, in the new order. Somebody else added or took one away meanwhile: the list is read again. */
  async order(admin: AuthMember, ids: string[]): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const all = await this.held(db);
      if (all.length !== ids.length || !all.every(({ id }) => ids.includes(id))) throw refuse('BANNERS_CHANGED', HttpStatus.CONFLICT);
      for (const [i, id] of ids.entries()) await db.siteBanner.update({ where: { id }, data: { position: i + 1 } });
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'banner.order', entityType: 'site_banner', details: { count: ids.length } });
    });
  }

  /** Gone from the website at once; "Undo" brings it back, then its photo leaves the storage too. */
  async remove(admin: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const { title } = await this.one(db, id);
      await db.siteBanner.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.log(db, admin, 'banner.remove', id, title);
    });
  }

  async restore(admin: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      if ((await this.held(db)).length >= LIMITS.banners) throw refuse('BANNERS_FULL', HttpStatus.CONFLICT);
      const row = await db.siteBanner.findFirst({ where: { id, ownerId: null, deletedAt: { gt: undoSince() } }, select: { title: true } });
      if (!row) throw new NotFoundException();
      await db.siteBanner.update({ where: { id }, data: { deletedAt: null } });
      await this.log(db, admin, 'banner.restore', id, row.title);
    });
  }

  /** One after the other: two at once would count, or number, the same. */
  private async held(db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('site_banners'))`;
    return db.siteBanner.findMany({ where: { ownerId: null, deletedAt: null }, orderBy: [...ORDER], select: { id: true, title: true, photoId: true, position: true } });
  }

  private async one(db: Db, id: string) {
    const row = await db.siteBanner.findFirst({ where: { id, ownerId: null, deletedAt: null }, select: { title: true, photoId: true, shown: true } });
    if (!row) throw new NotFoundException();
    return row;
  }

  private log(db: Db, admin: AuthMember, action: AuditAction, entityId: string, to: string, from = to): Promise<void> {
    return writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action, entityType: 'site_banner', entityId, details: { from, to } });
  }
}
