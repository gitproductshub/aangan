import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { FILE_RULES, type FileKind, videoFits } from '@aangan/validation';
import { alertSuperAdmin } from '../monitoring/alerts.js';
import { BrandService } from '../brand/brand.service.js';
import { fileKey, type FileSize } from '../files/file-links.js';
import { pdfIsSafe } from '../files/pdf.js';
import { brandPhoto, type PictureShape, readyPhoto, shapedPhoto } from '../files/photo.js';
import { cleanVideo } from '../files/video.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';
import type { ListingFile } from './listing-files.js';
import { refuse } from './listing-refusal.js';
import { VideoMinutesService } from './video-minutes.service.js';

type About = Pick<ListingFile, 'bytes' | 'width' | 'height' | 'seconds'>;
/** A picture that is in the storage and has no property yet. */
export type KeptPhoto = Pick<ListingFile, 'id' | 'bytes' | 'width' | 'height'>;
/** A request whose body is the file itself. */
export type Sent = Readable & { headers: { 'content-length'?: string } };

/** Every photo, video and PDF that a member sends is checked, cleaned and stored here (V5-24 "Files"), for a property (Phase 3.3) and a project (Phase 6.2). */
@Injectable()
export class FileKeeper {
  private readonly logger = new Logger('FileKeeper');

  constructor(
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly minutes: VideoMinutesService,
    private readonly brand: BrandService,
  ) {}

  get on(): boolean {
    return this.storage !== null;
  }

  /** One of our own pictures, ready as it is: for the properties of the test accounts. */
  async keep({ big, small }: { big: Buffer; small: Buffer }): Promise<KeptPhoto> {
    const storage = this.open();
    const id = randomUUID();
    await Promise.all([this.put(storage, id, 'big', big, 'image/webp', big.length), this.put(storage, id, 'small', small, 'image/webp', small.length)]);
    return { id, bytes: big.length + small.length, width: 1200, height: 900 };
  }

  /** The same with a PDF of our own. */
  async keepPdf(file: Buffer): Promise<Pick<ListingFile, 'id' | 'bytes'>> {
    const id = randomUUID();
    await this.put(this.open(), id, 'file', file, 'application/pdf', file.length);
    return { id, bytes: file.length };
  }

  /** Before anything is read: the storage works, and the sender does not say that it is too big. */
  fits(kind: FileKind, body: Sent): void {
    this.open();
    if (Number(body.headers['content-length'] ?? 0) > FILE_RULES[kind].bytes) throw refuse('FILE_TOO_BIG', HttpStatus.PAYLOAD_TOO_LARGE);
  }

  /** In the storage, as nobody's yet: the caller writes whose it is, or takes it away again. */
  async store(kind: FileKind, body: Readable): Promise<About & { id: string }> {
    const storage = this.open();
    const id = randomUUID();
    return { id, ...(await (kind === 'VIDEO' ? this.keepVideo(storage, id, body) : this.keepSmall(storage, id, kind, body))) };
  }

  private open(): FileStorage {
    if (!this.storage) throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    return this.storage;
  }

  /** A picture that stands for a member: his face, the logo or the banner of a company. */
  async keepPicture(body: Readable, shape: PictureShape): Promise<string> {
    const storage = this.open();
    const picture = await shapedPhoto(await whole(body, FILE_RULES.PHOTO.bytes), shape);
    if (!picture) throw refuse('FILE_NOT_PHOTO', HttpStatus.UNPROCESSABLE_ENTITY);
    const id = randomUUID();
    await Promise.all([this.put(storage, id, 'big', picture.big, 'image/webp', picture.big.length), this.put(storage, id, 'small', picture.small, 'image/webp', picture.small.length)]);
    return id;
  }

  /** Logo and app icon (Phase 10.12): PNG, so what is see-through stays so. */
  async keepBrand(body: Readable, isLogo: boolean): Promise<string> {
    const storage = this.open();
    const picture = await brandPhoto(await whole(body, FILE_RULES.PHOTO.bytes), isLogo);
    if (!picture) throw refuse('FILE_NOT_PHOTO', HttpStatus.UNPROCESSABLE_ENTITY);
    const id = randomUUID();
    await Promise.all([this.put(storage, id, 'big', picture.big, 'image/png', picture.big.length), this.put(storage, id, 'small', picture.small, 'image/png', picture.small.length)]);
    return id;
  }

  private async keepSmall(storage: FileStorage, id: string, kind: 'PHOTO' | 'PDF', body: Readable): Promise<About> {
    const file = await whole(body, FILE_RULES[kind].bytes);
    if (kind === 'PDF') {
      if (!pdfIsSafe(file)) throw refuse('FILE_NOT_PDF', HttpStatus.UNPROCESSABLE_ENTITY);
      await this.put(storage, id, 'file', file, 'application/pdf', file.length);
      return { bytes: file.length, width: null, height: null, seconds: null };
    }
    const photo = await readyPhoto(file, { mark: await this.brand.mark() });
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
      alertSuperAdmin(this.logger, `a file could not be stored: ${error instanceof Error ? error.message : 'unknown error'}`, { kind: 'COMPANY', company: 'storage' });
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
