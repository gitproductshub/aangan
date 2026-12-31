import { buffer } from 'node:stream/consumers';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { FILE_RULES, type TicketFileKind } from '@aangan/validation';
import { alertSuperAdmin } from '../monitoring/alerts.js';
import { storeSealed } from '../broker/diary/diary-store.js';
import { decryptFile, timeId } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { diaryKey, type FileSize } from '../files/file-links.js';
import { pdfIsSafe } from '../files/pdf.js';
import { readyPhoto } from '../files/photo.js';
import { type Sent, whole } from '../listings/file-keeper.service.js';
import { GoneFilesService } from '../listings/gone-files.service.js';
import { refuse } from '../listings/listing-refusal.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';

const TYPE: Record<TicketFileKind, string> = { PHOTO: 'image/webp', PDF: 'application/pdf' };
export interface OpenedFile {
  type: string;
  file: Buffer;
}

/**
 * Screenshots and papers of tickets (Common p4; Phase 9.2) and of payments (Phase 11.4): checked and cleaned like every file, then encrypted before they lie in the storage. Whoever asks for
 * one has been checked by the caller.
 */
@Injectable()
export class TicketFilesService {
  private readonly logger = new Logger('TicketFiles');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly gone: GoneFilesService,
  ) {}

  /** `write` puts the row into the database; when it refuses, the file goes again. */
  async store(kind: TicketFileKind, body: Sent, before: () => Promise<unknown>, write: (file: { id: string; kind: TicketFileKind; bytes: number }) => Promise<unknown>): Promise<{ id: string }> {
    const storage = this.storage;
    if (!storage) throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    if (Number(body.headers['content-length'] ?? 0) > FILE_RULES[kind].bytes) throw refuse('FILE_TOO_BIG', HttpStatus.PAYLOAD_TOO_LARGE);
    await before();
    const id = timeId();
    const parts = await this.parts(kind, await whole(body, FILE_RULES[kind].bytes));
    try {
      await storeSealed(storage, this.config.hashSecret, id, parts).catch((error: unknown) => this.off('stored', error));
      await write({ id, kind, bytes: parts.reduce((sum, [, part]) => sum + part.length, 0) });
    } catch (error) {
      await this.gone.takeAway(id, kind, diaryKey);
      throw error;
    }
    return { id };
  }

  /** Read whole: only then it is sure that nobody changed it in the storage. */
  async open({ id, kind }: { id: string; kind: string }, size: FileSize): Promise<OpenedFile> {
    const sealed = await this.storage?.get(diaryKey(id, size)).then((found) => found && buffer(found.body)).catch((error: unknown) => this.off('read', error));
    const file = sealed && decryptFile(this.config.hashSecret, `${id}/${size}`, sealed);
    if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
    return { type: TYPE[kind as TicketFileKind], file };
  }

  private off(what: string, error: unknown): never {
    alertSuperAdmin(this.logger, `a file of a ticket could not be ${what}: ${error instanceof Error ? error.message : 'unknown error'}`, { kind: 'COMPANY', company: 'storage' });
    throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
  }

  private async parts(kind: TicketFileKind, file: Buffer): Promise<[FileSize, Buffer][]> {
    if (kind === 'PDF') {
      if (!pdfIsSafe(file)) throw refuse('FILE_NOT_PDF', HttpStatus.UNPROCESSABLE_ENTITY);
      return [['file', file]];
    }
    const photo = await readyPhoto(file, { mark: false });
    if (!photo) throw refuse('FILE_NOT_PHOTO', HttpStatus.UNPROCESSABLE_ENTITY);
    return [['big', photo.big], ['small', photo.small]];
  }
}
