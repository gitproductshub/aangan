import type { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { DIARY, FILE_RULES } from '@aangan/validation';
import { alertSuperAdmin } from '../../monitoring/alerts.js';
import { actorOf } from '../../admin/members.service.js';
import type { AuthMember } from '../../auth/auth.service.js';
import { decryptFile, timeId } from '../../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../../common/list-page.js';
import { askedKeys, searchKeys } from '../../common/search-keys.js';
import { APP_CONFIG, type AppConfig } from '../../config.js';
import { DatabaseService, type Db } from '../../database/database.service.js';
import { diaryKey, type FileSize } from '../../files/file-links.js';
import { pdfIsSafe } from '../../files/pdf.js';
import { readyPhoto } from '../../files/photo.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { GoneFilesService, undoSince } from '../../listings/gone-files.service.js';
import { whole } from '../../listings/file-keeper.service.js';
import { mayAdd, refuse } from '../../listings/listing-refusal.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/storage.types.js';
import { openWords, sealWords } from '../broker-book.js';
import { holdDiary } from './diary-contacts.service.js';
import { diaryFile, own } from './diary-shapes.js';
import { storeSealed } from './diary-store.js';

export const DIARY_FILE_KINDS = ['PHOTO', 'PDF'] as const;
export type DiaryFileKind = (typeof DIARY_FILE_KINDS)[number];
export interface DiaryFileLine {
  id: string;
  kind: DiaryFileKind;
  name: string | null;
  url: string;
  /** Of a photo. */
  small: string | null;
  bytes: number;
  at: string;
}
/** Files one broker may add in 24 hours (V5-24 abuse limits). */
const MOST_A_DAY = 150;
const TYPE: Record<DiaryFileKind, string> = { PHOTO: 'image/webp', PDF: 'application/pdf' };

/**
 * "Private Files" of a broker (P4, V5-24; Phase 5.5): photos and PDFs. In the storage they lie encrypted, so whoever got into it would see nothing; they come
 * back only through here, with the login of the broker himself, never by a link.
 */
@Injectable()
export class DiaryFilesService {
  private readonly logger = new Logger('DiaryFiles');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly database: DatabaseService,
    private readonly gone: GoneFilesService,
  ) {}

  async list(member: AuthMember, { kind, q }: { kind?: DiaryFileKind; q?: string }, page: ListQuery): Promise<ListPage<DiaryFileLine>> {
    mayAdd(member);
    const keys = q ? askedKeys(this.config.hashSecret, q) : [];
    // The photos of a property stand with the property.
    const where: Prisma.BrokerFileWhereInput = { ...own(member.userId), propertyId: null, kind, ...(q ? (keys.length > 0 ? { searchKeys: { hasEvery: keys } } : { id: { in: [] } }) : {}) };
    return this.database.run(actorOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.brokerFile.findMany({ where: { AND: [where, from] }, ...rest }), () => db.brokerFile.count({ where }));
      return {
        ...found,
        items: found.items.map((f) => {
          const photo = f.kind === 'PHOTO';
          return { id: f.id, kind: f.kind as DiaryFileKind, name: openWords(this.config.hashSecret, f.nameEncrypted), url: diaryFile(f.id, photo ? 'big' : 'file'), small: photo ? diaryFile(f.id, 'small') : null, bytes: f.bytes, at: f.createdAt.toISOString() };
        }),
      };
    });
  }

  /** The request body is the file itself. Its name comes afterwards (`rename`), so it stands in no address. */
  async add(member: AuthMember, kind: DiaryFileKind, propertyId: string | null, body: Readable & { headers: { 'content-length'?: string } }): Promise<{ id: string }> {
    mayAdd(member);
    const storage = this.storage;
    if (!storage) throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    if (Number(body.headers['content-length'] ?? 0) > FILE_RULES[kind].bytes) throw refuse('FILE_TOO_BIG', HttpStatus.PAYLOAD_TOO_LARGE);
    await this.database.run(actorOf(member), (db) => this.room(db, member, propertyId));
    const id = timeId();
    const file = await whole(body, FILE_RULES[kind].bytes);
    const parts = await this.parts(kind, file);
    try {
      await storeSealed(storage, this.config.hashSecret, id, parts).catch((error: unknown) => {
        alertSuperAdmin(this.logger, `a file could not be stored: ${error instanceof Error ? error.message : 'unknown error'}`, { kind: 'COMPANY', company: 'storage' });
        throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
      });
      await this.database.run(actorOf(member), async (db) => {
        // Once more: several files come at the same time.
        await this.room(db, member, propertyId);
        await db.brokerFile.create({ data: { id, brokerId: member.userId, kind, propertyId, bytes: parts.reduce((sum, [, part]) => sum + part.length, 0) } });
      });
    } catch (error) {
      await this.gone.takeAway(id, kind, diaryKey);
      throw error;
    }
    return { id };
  }

  /** The file, opened. Read whole: only then it is sure that nobody changed it in the storage. */
  async open(member: AuthMember, id: string, size: FileSize): Promise<{ type: string; file: Buffer }> {
    mayAdd(member);
    const row = await this.database.run(actorOf(member), (db) => db.brokerFile.findFirst({ where: { id, ...own(member.userId), OR: [{ propertyId: null }, { property: { deletedAt: null } }] }, select: { kind: true } }));
    if (!row) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
    const sealed = await this.storage?.get(diaryKey(id, size)).then((found) => found && buffer(found.body)).catch((error: unknown) => {
      this.logger.error(`File not read: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    });
    const file = sealed && decryptFile(this.config.hashSecret, `${id}/${size}`, sealed);
    if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
    return { type: TYPE[row.kind as DiaryFileKind], file };
  }

  async rename(member: AuthMember, id: string, name: string): Promise<void> {
    mayAdd(member);
    const secret = this.config.hashSecret;
    await this.changed(member, { id, ...own(member.userId) }, { nameEncrypted: sealWords(secret, name), searchKeys: searchKeys(secret, name, null) });
  }

  async remove(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.changed(member, { id, ...own(member.userId) }, { deletedAt: new Date() });
  }

  async restore(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.changed(member, { id, brokerId: member.userId, deletedAt: { gte: undoSince() } }, { deletedAt: null });
  }

  private async changed(member: AuthMember, where: Prisma.BrokerFileWhereInput, data: Prisma.BrokerFileUncheckedUpdateManyInput): Promise<void> {
    const { count } = await this.database.run(actorOf(member), (db) => db.brokerFile.updateMany({ where, data }));
    if (count === 0) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
  }

  private async room(db: Db, member: AuthMember, propertyId: string | null): Promise<void> {
    await holdDiary(db, member.userId);
    if (propertyId && !(await db.brokerProperty.findFirst({ where: { id: propertyId, ...own(member.userId) }, select: { id: true } }))) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
    if ((await db.brokerFile.count({ where: { brokerId: member.userId, createdAt: { gt: new Date(Date.now() - 24 * 3_600_000) } } })) >= MOST_A_DAY) throw refuse('FILES_TOO_MANY', HttpStatus.TOO_MANY_REQUESTS);
    if ((await db.brokerFile.count({ where: { ...own(member.userId), propertyId } })) >= (propertyId ? DIARY.photos : DIARY.files)) throw refuse('DIARY_FULL', HttpStatus.CONFLICT);
  }

  private async parts(kind: DiaryFileKind, file: Buffer): Promise<[FileSize, Buffer][]> {
    if (kind === 'PDF') {
      if (!pdfIsSafe(file)) throw refuse('FILE_NOT_PDF', HttpStatus.UNPROCESSABLE_ENTITY);
      return [['file', file]];
    }
    const photo = await readyPhoto(file, { mark: false });
    if (!photo) throw refuse('FILE_NOT_PHOTO', HttpStatus.UNPROCESSABLE_ENTITY);
    return [['big', photo.big], ['small', photo.small]];
  }
}
