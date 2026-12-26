import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { FILE_RULES, type FileKind, videoFits } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { ownerReads } from '../agreements/agreement-close.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { fileKey, type FileSize } from '../files/file-links.js';
import { pdfIsSafe } from '../files/pdf.js';
import { type PictureShape, readyPhoto, shapedPhoto } from '../files/photo.js';
import { cleanVideo } from '../files/video.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';
import { GoneFilesService, undoSince } from './gone-files.service.js';
import { type ListingFile, listingFile, STILL_THERE } from './listing-files.js';
import { mayAdd, refuse } from './listing-refusal.js';
import { VideoMinutesService } from './video-minutes.service.js';

/** Files one member may add in 24 hours (V5-24 abuse limits): ten properties full of photos. */
const MOST_A_DAY = 150;

type About = Pick<ListingFile, 'bytes' | 'width' | 'height' | 'seconds'>;
/** A picture that is in the storage and has no property yet. */
export type KeptPhoto = Pick<ListingFile, 'id' | 'bytes' | 'width' | 'height'>;

/** Photos, one video and PDFs of a member's own property, while it is being written (Common p3-4, V5-24 "Files"; Phase 3.3). */
@Injectable()
export class ListingFilesService {
  private readonly logger = new Logger('ListingFiles');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly database: DatabaseService,
    private readonly minutes: VideoMinutesService,
    private readonly gone: GoneFilesService,
  ) {}

  async add(member: AuthMember, listingId: string, { kind, name }: { kind: FileKind; name?: string }, body: Readable & { headers: { 'content-length'?: string } }): Promise<ListingFile> {
    mayAdd(member);
    const storage = this.storage;
    if (!storage) throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    if (Number(body.headers['content-length'] ?? 0) > FILE_RULES[kind].bytes) throw refuse('FILE_TOO_BIG', HttpStatus.PAYLOAD_TOO_LARGE);
    await this.database.run(actorOf(member), (db) => this.room(db, member, listingId, kind));
    const id = randomUUID();
    const about = await (kind === 'VIDEO' ? this.keepVideo(storage, id, body) : this.keepSmall(storage, id, kind, body));
    try {
      return await this.database.run(actorOf(member), async (db) => {
        // Once more: several files come at the same time.
        const last = await this.room(db, member, listingId, kind);
        const row = await db.listingFile.create({ data: { id, listingId, ownerId: member.userId, kind, position: last + 1, name: kind === 'PDF' ? name || null : null, ...about } });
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
    return this.database.run(actorOf(member), async (db) => {
      await this.draft(db, member, listingId);
      const file = await db.listingFile.findFirst({ where: { id, listingId, inStorage: true, OR: [STILL_THERE, { deletedAt: { gt: undoSince() } }] } });
      if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
      if (file.deletedAt) {
        if ((await db.listingFile.count({ where: { ...STILL_THERE, listingId, kind: file.kind } })) >= FILE_RULES[file.kind as FileKind].most) throw refuse('FILES_FULL', HttpStatus.CONFLICT);
        await db.listingFile.update({ where: { id }, data: { deletedAt: null } });
      }
      return listingFile(this.config.hashSecret, file);
    });
  }

  get on(): boolean {
    return this.storage !== null;
  }

  /** One of our own pictures, ready as it is: for the properties of the test accounts. */
  async keep({ big, small }: { big: Buffer; small: Buffer }): Promise<KeptPhoto> {
    const storage = this.storage;
    if (!storage) throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    const id = randomUUID();
    await Promise.all([this.put(storage, id, 'big', big, 'image/webp', big.length), this.put(storage, id, 'small', small, 'image/webp', small.length)]);
    return { id, bytes: big.length + small.length, width: 1200, height: 900 };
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
  private async draft(db: Db, member: AuthMember, listingId: string): Promise<void> {
    const [listing] = await db.$queryRaw<{ status: string }[]>`SELECT status FROM listings WHERE id = ${listingId}::uuid AND owner_id = ${member.userId}::uuid AND deleted_at IS NULL FOR UPDATE`;
    if (!listing) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
    if (listing.status !== 'DRAFT' || (await ownerReads(db, listingId))) throw refuse('LISTING_SENT', HttpStatus.CONFLICT);
  }

  /** There is room for one more of this kind; gives the last place taken. */
  private async room(db: Db, member: AuthMember, listingId: string, kind: FileKind): Promise<number> {
    await this.draft(db, member, listingId);
    const today = await db.listingFile.count({ where: { ownerId: member.userId, createdAt: { gt: new Date(Date.now() - 24 * 60 * 60_000) } } });
    if (today >= MOST_A_DAY) throw refuse('FILES_TOO_MANY', HttpStatus.TOO_MANY_REQUESTS);
    const { _count, _max } = await db.listingFile.aggregate({ where: { ...STILL_THERE, listingId, kind }, _count: true, _max: { position: true } });
    if (_count >= FILE_RULES[kind].most) throw refuse('FILES_FULL', HttpStatus.CONFLICT);
    return _max.position ?? 0;
  }

  /** A picture that stands for a member: his face, the logo or the banner of a company. */
  async keepPicture(body: Readable, shape: PictureShape): Promise<string> {
    const storage = this.storage;
    if (!storage) throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    const picture = await shapedPhoto(await whole(body, FILE_RULES.PHOTO.bytes), shape);
    if (!picture) throw refuse('FILE_NOT_PHOTO', HttpStatus.UNPROCESSABLE_ENTITY);
    const id = randomUUID();
    await Promise.all([this.put(storage, id, 'big', picture.big, 'image/webp', picture.big.length), this.put(storage, id, 'small', picture.small, 'image/webp', picture.small.length)]);
    return id;
  }

  private async keepSmall(storage: FileStorage, id: string, kind: 'PHOTO' | 'PDF', body: Readable): Promise<About> {
    const file = await whole(body, FILE_RULES[kind].bytes);
    if (kind === 'PDF') {
      if (!pdfIsSafe(file)) throw refuse('FILE_NOT_PDF', HttpStatus.UNPROCESSABLE_ENTITY);
      await this.put(storage, id, 'file', file, 'application/pdf', file.length);
      return { bytes: file.length, width: null, height: null, seconds: null };
    }
    const photo = await readyPhoto(file);
    if (!photo) throw refuse('FILE_NOT_PHOTO', HttpStatus.UNPROCESSABLE_ENTITY);
    await Promise.all([this.put(storage, id, 'big', photo.big, 'image/webp', photo.big.length), this.put(storage, id, 'small', photo.small, 'image/webp', photo.small.length)]);
    return { bytes: photo.big.length + photo.small.length, width: photo.width, height: photo.height, seconds: null };
  }

  /** A video goes over the disk: it is too big for the memory of a small server. */
  private async keepVideo(storage: FileStorage, id: string, body: Readable): Promise<About> {
    const folder = await mkdtemp(path.join(tmpdir(), 'aangan-video-'));
    try {
      const file = path.join(folder, 'video');
      await pipeline(body, atMost(FILE_RULES.VIDEO.bytes), createWriteStream(file));
      const video = await cleanVideo(file);
      if (!video) throw refuse('FILE_NOT_VIDEO', HttpStatus.UNPROCESSABLE_ENTITY);
      if (!videoFits(video.seconds, await this.minutes.current())) throw refuse('VIDEO_TOO_LONG', HttpStatus.UNPROCESSABLE_ENTITY);
      const bytes = (await stat(file)).size;
      await this.put(storage, id, 'file', () => createReadStream(file), 'video/mp4', bytes);
      return { bytes, width: null, height: null, seconds: Math.max(1, Math.round(video.seconds)) };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  private async put(storage: FileStorage, id: string, size: FileSize, body: Buffer | (() => Readable), type: string, bytes: number): Promise<void> {
    await storage.put(fileKey(id, size), body, { type, bytes }).catch((error: unknown) => {
      this.logger.error(`SUPER ADMIN ALERT: a file could not be stored: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    });
  }
}

/** A file as it comes in, up to so many bytes. */
export async function whole(body: Readable, most: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  await pipeline(body, atMost(most), async (source: AsyncIterable<Buffer>) => {
    for await (const part of source) parts.push(part);
  });
  return Buffer.concat(parts);
}

/** Stops at so many bytes, also when the sender said something else. */
function atMost(bytes: number): Transform {
  let had = 0;
  return new Transform({
    transform(part: Buffer, _, done) {
      had += part.length;
      if (had > bytes) done(refuse('FILE_TOO_BIG', HttpStatus.PAYLOAD_TOO_LARGE));
      else done(null, part);
    },
  });
}
