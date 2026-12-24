import { HttpException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { actorOf } from './members.service.js';

export interface NoteView {
  id: string;
  text: string;
  at: string;
}

/** Open notes of one person: more would be a list, not a reminder. */
export const MAX_NOTES = 100;
const PURPOSE = 'admin-note';

/** "My notes" on Super Admin's Home (owner, 25/12/2026; Phase 2.8): only for the person who writes them; encrypted. */
@Injectable()
export class NotesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  /** The open ones, the newest first. */
  async list(admin: AuthMember): Promise<NoteView[]> {
    const rows = await this.database.run(actorOf(admin), (db) =>
      db.adminNote.findMany({ where: { userId: admin.userId, doneAt: null }, orderBy: { id: 'desc' }, take: MAX_NOTES }),
    );
    return rows.map((r) => ({ id: r.id, text: decryptText(this.config.hashSecret, PURPOSE, r.textEncrypted) ?? '', at: r.createdAt.toISOString() }));
  }

  async add(admin: AuthMember, text: string): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      if ((await db.adminNote.count({ where: { userId: admin.userId, doneAt: null } })) >= MAX_NOTES) {
        throw new HttpException({ statusCode: HttpStatus.CONFLICT, code: 'NOTES_FULL' }, HttpStatus.CONFLICT);
      }
      await db.adminNote.create({ data: { userId: admin.userId, textEncrypted: encryptText(this.config.hashSecret, PURPOSE, text) } });
    });
  }

  /** The circle: done = the note goes away; not done = "Undo" brings it back. Nothing is deleted. */
  async mark(admin: AuthMember, id: string, done: boolean): Promise<void> {
    const { count } = await this.database.run(actorOf(admin), (db) => db.adminNote.updateMany({ where: { id, userId: admin.userId }, data: { doneAt: done ? new Date() : null } }));
    if (count === 0) throw new NotFoundException();
  }
}
