import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { actorOf } from '../../admin/members.service.js';
import type { AuthMember } from '../../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../../config.js';
import { DatabaseService, type Db } from '../../database/database.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { undoSince } from '../../listings/gone-files.service.js';
import { mayAdd, refuse } from '../../listings/listing-refusal.js';
import { sealWords } from '../broker-book.js';
import { type DiaryNote, NOTE_THERE, noteLine, OF_NOTE, own } from './diary-shapes.js';

/** NOTES = without a time; REMIND = with one, the next first; DONE = ticked off. */
export const NOTE_SHOWS = ['REMIND', 'NOTES', 'DONE'] as const;
export type NoteShow = (typeof NOTE_SHOWS)[number];
export interface NoteInput {
  text: string;
  /** null = no reminder; undefined = stays as it is. */
  remindAt?: Date | null;
}
export interface NoteAbout {
  contactId: string | null;
  propertyId: string | null;
}

/** Reminders still open: nobody has so many, and all of them stand on one page, the late ones first. */
const MOST_OPEN = 200;
const SHOWN: Record<NoteShow, Prisma.BrokerNoteWhereInput> = { REMIND: { remindAt: { not: null }, doneAt: null }, NOTES: { remindAt: null, doneAt: null }, DONE: { doneAt: { not: null } } };
export const openReminders = (brokerId: string, until: Date): Prisma.BrokerNoteWhereInput => ({ ...own(brokerId), ...NOTE_THERE, doneAt: null, remindAt: { lt: until } });

/** "Private Notes aur Reminders" of a broker (P4; Phase 5.5): what was said, when to meet; alone, or about a contact or a property of his diary. */
@Injectable()
export class DiaryNotesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(member: AuthMember, show: NoteShow, page: ListQuery): Promise<ListPage<DiaryNote>> {
    mayAdd(member);
    const where: Prisma.BrokerNoteWhereInput = { ...own(member.userId), ...NOTE_THERE, ...SHOWN[show] };
    return this.database.run(actorOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.brokerNote.findMany({ where: { AND: [where, from] }, ...rest, include: OF_NOTE }), () => db.brokerNote.count({ where }));
      return { ...found, items: found.items.map((row) => noteLine(this.config.hashSecret, row)) };
    });
  }

  /** All open reminders in the order of their time. */
  async reminders(member: AuthMember): Promise<DiaryNote[]> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      const rows = await db.brokerNote.findMany({ where: { ...own(member.userId), ...NOTE_THERE, ...SHOWN.REMIND }, orderBy: [{ remindAt: 'asc' }, { id: 'asc' }], take: MOST_OPEN, include: OF_NOTE });
      return rows.map((row) => noteLine(this.config.hashSecret, row));
    });
  }

  async add(member: AuthMember, { text, remindAt }: NoteInput, about: NoteAbout): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      await this.there(db, member, about);
      return db.brokerNote.create({ data: { brokerId: member.userId, textEncrypted: this.seal(text), remindAt: remindAt ?? null, ...about }, select: { id: true } });
    });
  }

  async change(member: AuthMember, id: string, { text, remindAt }: NoteInput): Promise<void> {
    mayAdd(member);
    // Another time: it has to be done again.
    await this.changed(member, id, { textEncrypted: this.seal(text), remindAt, ...(remindAt ? { doneAt: null } : {}) });
  }

  async done(member: AuthMember, id: string, done: boolean): Promise<void> {
    mayAdd(member);
    await this.changed(member, id, { doneAt: done ? new Date() : null });
  }

  async remove(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.changed(member, id, { deletedAt: new Date() });
  }

  async restore(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(actorOf(member), (db) => db.brokerNote.updateMany({ where: { id, brokerId: member.userId, deletedAt: { gte: undoSince() } }, data: { deletedAt: null } }));
    if (count === 0) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
  }

  private readonly seal = (text: string) => sealWords(this.config.hashSecret, text);

  /** It hangs only at something of his own that is still there. */
  private async there(db: Db, member: AuthMember, { contactId, propertyId }: NoteAbout): Promise<void> {
    if (contactId && !(await db.brokerContact.findFirst({ where: { id: contactId, ...own(member.userId) }, select: { id: true } }))) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
    if (propertyId && !(await db.brokerProperty.findFirst({ where: { id: propertyId, ...own(member.userId) }, select: { id: true } }))) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
  }

  private async changed(member: AuthMember, id: string, data: Prisma.BrokerNoteUncheckedUpdateManyInput): Promise<void> {
    const { count } = await this.database.run(actorOf(member), (db) => db.brokerNote.updateMany({ where: { id, ...own(member.userId) }, data }));
    if (count === 0) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
  }
}
