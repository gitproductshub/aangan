import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { FileKind, ProjectFileKind } from '@aangan/validation';
import { DatabaseService } from '../database/database.service.js';
import { diaryKey, fileKey, type FileSize } from '../files/file-links.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';

const MINUTE = 60_000;
/** "Undo" stands on the screen for some seconds; the server gives it these minutes. */
export const UNDO_MS = 10 * MINUTE;
export const undoSince = (now = Date.now()): Date => new Date(now - UNDO_MS);
/** So many files at a time; the rest a minute later. */
const AT_ONCE = 50;
type AnyKind = FileKind | ProjectFileKind;
const PICTURE = ['big', 'small'] as const;
const SIZES: Record<AnyKind, readonly FileSize[]> = { PHOTO: PICTURE, PLAN: PICTURE, MASTER: PICTURE, DESIGN: PICTURE, VIDEO: ['file'], PDF: ['file'], BROCHURE: ['file'] };

/**
 * Files that were deleted, alone or with their draft, leave the storage when "Undo" is over (Common p4; Phase 3.10). Looked at every minute;
 * what a sleeping server or a storage that does not answer left behind is taken the next time. Until then nobody gets a link to them.
 */
@Injectable()
export class GoneFilesService implements OnModuleDestroy {
  private readonly logger = new Logger('GoneFiles');
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly database: DatabaseService,
  ) {}

  /** Called once the server listens (main.ts). */
  start(): void {
    this.timer = setInterval(() => void this.takeOld().catch(() => this.logger.warn('deleted files could not be looked at')), MINUTE);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async takeOld(): Promise<void> {
    if (!this.storage) return;
    const before = undoSince();
    await this.takeDiary(before);
    await this.takeBanners(before);
    const files = await this.database.run({ kind: 'system', reason: 'deleted files' }, (db) =>
      db.listingFile.findMany({
        where: { inStorage: true, OR: [{ deletedAt: { lte: before } }, { listing: { status: 'DRAFT', deletedAt: { lte: before } } }] },
        select: { id: true, kind: true },
        take: AT_ONCE,
      }),
    );
    await this.take(files);
    await this.takeProjects(before);
    await this.takeShops(before);
  }

  /** The photo of a banner (Phase 7.11) or an event (Phase 10.13) that Super Admin took away. */
  private async takeBanners(before: Date): Promise<void> {
    const rows = await this.database.run({ kind: 'system', reason: 'deleted banners' }, (db) => db.siteBanner.findMany({ where: { deletedAt: { lte: before }, photoId: { not: null } }, select: { id: true, photoId: true }, take: AT_ONCE }));
    const gone = await this.gone(rows.map((r) => ({ id: r.photoId ?? '', kind: 'PHOTO' })));
    if (gone.length > 0) await this.database.run({ kind: 'system', reason: 'deleted banners' }, (db) => db.siteBanner.updateMany({ where: { photoId: { in: gone } }, data: { photoId: null } }));
    const events = await this.database.run({ kind: 'system', reason: 'deleted events' }, (db) => db.siteEvent.findMany({ where: { deletedAt: { lte: before }, photoId: { not: null } }, select: { photoId: true }, take: AT_ONCE }));
    const over = await this.gone(events.map((r) => ({ id: r.photoId ?? '', kind: 'PHOTO' })));
    if (over.length > 0) await this.database.run({ kind: 'system', reason: 'deleted events' }, (db) => db.siteEvent.updateMany({ where: { photoId: { in: over } }, data: { photoId: null } }));
  }

  /** The same of the projects of the builders (Phase 6.2). */
  private async takeProjects(before: Date): Promise<void> {
    const files = await this.database.run({ kind: 'system', reason: 'deleted project files' }, (db) =>
      db.projectFile.findMany({ where: { inStorage: true, OR: [{ deletedAt: { lte: before } }, { project: { deletedAt: { lte: before }, OR: [{ status: 'DRAFT' }, { isTest: true }] } }] }, select: { id: true, kind: true }, take: AT_ONCE }),
    );
    const ids = await this.gone(files);
    if (ids.length > 0) await this.database.run({ kind: 'system', reason: 'deleted project files' }, (db) => db.projectFile.updateMany({ where: { id: { in: ids } }, data: { inStorage: false } }));
  }

  /** Of the vendors: old work, and the photo of a service that was taken away (Phase 8.2). */
  private async takeShops(before: Date): Promise<void> {
    const why = { kind: 'system', reason: 'deleted files of shops' } as const;
    const [files, services] = await this.database.run(why, async (db) => [
      await db.vendorFile.findMany({ where: { inStorage: true, deletedAt: { lte: before } }, select: { id: true, kind: true }, take: AT_ONCE }),
      await db.vendorService.findMany({ where: { photoId: { not: null }, deletedAt: { lte: before } }, select: { photoId: true }, take: AT_ONCE }),
    ]);
    const ids = await this.gone([...files, ...services.map((s) => ({ id: s.photoId ?? '', kind: 'PHOTO' }))]);
    if (ids.length === 0) return;
    await this.database.run(why, async (db) => {
      await db.vendorFile.updateMany({ where: { id: { in: ids } }, data: { inStorage: false } });
      await db.vendorService.updateMany({ where: { photoId: { in: ids } }, data: { photoId: null } });
    });
  }

  /** The diaries of the brokers: nobody can look into them here, the database only says which files have to go. */
  private async takeDiary(before: Date): Promise<void> {
    const files = await this.database.run({ kind: 'system', reason: 'deleted diary files' }, async (db) => {
      await db.$executeRaw`SELECT diary_sweep(${before}::timestamptz)`;
      return db.goneFile.findMany({ orderBy: { goneAt: 'asc' }, take: AT_ONCE });
    });
    const gone = await Promise.all(files.map(async (f) => ((await this.takeAway(f.id, f.kind as FileKind, diaryKey)) ? [f.id] : [])));
    if (gone.flat().length > 0) await this.database.run({ kind: 'system', reason: 'deleted diary files' }, (db) => db.goneFile.deleteMany({ where: { id: { in: gone.flat() } } }));
  }

  /** Out of the storage now. One that could not be reached is tried again by `takeOld`. */
  async take(files: { id: string; kind: string }[]): Promise<void> {
    const ids = await this.gone(files);
    if (ids.length === 0) return;
    await this.database.run({ kind: 'system', reason: 'deleted files' }, async (db) => {
      await db.listingFile.updateMany({ where: { id: { in: ids }, deletedAt: null }, data: { deletedAt: new Date() } });
      await db.listingFile.updateMany({ where: { id: { in: ids } }, data: { inStorage: false } });
    });
  }

  private async gone(files: { id: string; kind: string }[]): Promise<string[]> {
    return (await Promise.all(files.map(async (f) => ((await this.takeAway(f.id, f.kind as AnyKind)) ? [f.id] : [])))).flat();
  }

  /** True = it is gone. */
  async takeAway(id: string, kind: AnyKind, keyOf = fileKey): Promise<boolean> {
    try {
      for (const size of SIZES[kind]) await this.storage?.remove(keyOf(id, size));
      return true;
    } catch (error) {
      this.logger.error(`File ${id} not removed: ${error instanceof Error ? error.message : 'unknown error'}`);
      return false;
    }
  }
}
