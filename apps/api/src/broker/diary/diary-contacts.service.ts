import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type ContactKind, DIARY } from '@aangan/validation';
import { actorOf } from '../../admin/members.service.js';
import { writeAudit } from '../../audit/audit.js';
import type { AuthMember } from '../../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../../common/list-page.js';
import { askedKeys } from '../../common/search-keys.js';
import { APP_CONFIG, type AppConfig } from '../../config.js';
import { DatabaseService, type Db } from '../../database/database.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { undoSince } from '../../listings/gone-files.service.js';
import { mayAdd, refuse } from '../../listings/listing-refusal.js';
import { type Names, names } from '../../listings/listing-view.js';
import { openWords } from '../broker-book.js';
import { type ContactInput, type ContactLine, contactLine, type DiaryNote, NOTE_THERE, noteLine, OF_NOTE, OF_PROPERTY, openDetails, own, type PropertyDetails, type PropertyLine, propertyLine, sealedContact } from './diary-shapes.js';

export interface ContactFull extends ContactLine {
  notes: DiaryNote[];
  properties: PropertyLine[];
}
/** Everything he wrote, for his Excel file. */
export interface DiaryExport {
  contacts: ContactLine[];
  properties: (PropertyDetails & { purpose: string; type: Names; owner: string | null; at: string })[];
  notes: DiaryNote[];
  files: { name: string | null; kind: string; bytes: number; at: string }[];
}

/** Far more than one contact ever has. */
const MOST_OF_ONE = 200;

/** One at a time per broker: two taps, or an import beside them, never write the same person twice. */
export const holdDiary = (db: Db, brokerId: string) => db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`diary:${brokerId}`}, 0))`;
/** The contact with this number, or a new one. */
export async function keepContact(db: Db, secret: string, brokerId: string, input: ContactInput): Promise<{ id: string; known: boolean }> {
  await holdDiary(db, brokerId);
  const known = input.phone ? await db.brokerContact.findFirst({ where: { ...own(brokerId), searchKeys: { hasEvery: askedKeys(secret, input.phone) } }, select: { id: true } }) : null;
  if (known) return { id: known.id, known: true };
  if ((await db.brokerContact.count({ where: own(brokerId) })) >= DIARY.contacts) throw refuse('DIARY_FULL', HttpStatus.CONFLICT);
  const { id } = await db.brokerContact.create({ data: { brokerId, ...sealedContact(secret, input) }, select: { id: true } });
  return { id, known: false };
}

/** "Private Contacts" of a broker (P4; Phase 5.5): read by nobody but him, in the database too. */
@Injectable()
export class DiaryContactsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(member: AuthMember, { kind, q }: { kind?: ContactKind; q?: string }, page: ListQuery): Promise<ListPage<ContactLine>> {
    mayAdd(member);
    const secret = this.config.hashSecret;
    const keys = q ? askedKeys(secret, q) : [];
    // Something was typed that no name can have ("..."): nobody, not everybody.
    const where: Prisma.BrokerContactWhereInput = { ...own(member.userId), kind, ...(q ? (keys.length > 0 ? { searchKeys: { hasEvery: keys } } : { id: { in: [] } }) : {}) };
    return this.database.run(actorOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.brokerContact.findMany({ where: { AND: [where, from] }, ...rest }), () => db.brokerContact.count({ where }));
      return { ...found, items: found.items.map((row) => contactLine(secret, row)) };
    });
  }

  async one(member: AuthMember, id: string): Promise<ContactFull> {
    mayAdd(member);
    const secret = this.config.hashSecret;
    return this.database.run(actorOf(member), async (db) => {
      const row = await db.brokerContact.findFirst({ where: { id, ...own(member.userId) } });
      if (!row) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
      const notes = await db.brokerNote.findMany({ where: { ...own(member.userId), contactId: id }, orderBy: { id: 'desc' }, take: MOST_OF_ONE, include: OF_NOTE });
      const properties = await db.brokerProperty.findMany({ where: { ...own(member.userId), contactId: id }, orderBy: { id: 'desc' }, take: MOST_OF_ONE, include: OF_PROPERTY });
      return { ...contactLine(secret, row), notes: notes.map((n) => noteLine(secret, n)), properties: properties.map((p) => propertyLine(secret, p)) };
    });
  }

  /** `known` = this number is in his contacts already: that one opens, nothing is written twice. */
  async add(member: AuthMember, input: ContactInput): Promise<{ id: string; known: boolean }> {
    mayAdd(member);
    return this.database.run(actorOf(member), (db) => keepContact(db, this.config.hashSecret, member.userId, input));
  }

  async change(member: AuthMember, id: string, input: ContactInput): Promise<void> {
    mayAdd(member);
    await this.changed(member, id, sealedContact(this.config.hashSecret, input));
  }

  /** From his phone or an Excel file: whose number is there already, or stands in it twice, is left as it is. */
  async import(member: AuthMember, kind: ContactKind, people: Omit<ContactInput, 'kind'>[]): Promise<{ added: number; known: number }> {
    mayAdd(member);
    const secret = this.config.hashSecret;
    const keyOf = (phone: string) => askedKeys(secret, phone)[0] ?? '';
    return this.database.run(actorOf(member), async (db) => {
      await holdDiary(db, member.userId);
      const asked = people.flatMap((p) => (p.phone ? [keyOf(p.phone)] : []));
      const there = asked.length > 0 ? await db.brokerContact.findMany({ where: { ...own(member.userId), searchKeys: { hasSome: asked } }, select: { searchKeys: true } }) : [];
      const seen = new Set(there.flatMap((c) => c.searchKeys));
      const fresh = people.filter(({ phone }) => {
        const key = phone ? keyOf(phone) : null;
        if (key === null) return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if ((await db.brokerContact.count({ where: own(member.userId) })) + fresh.length > DIARY.contacts) throw refuse('DIARY_FULL', HttpStatus.CONFLICT);
      await db.brokerContact.createMany({ data: fresh.map((p) => ({ brokerId: member.userId, ...sealedContact(secret, { kind, ...p }) })) });
      return { added: fresh.length, known: people.length - fresh.length };
    });
  }

  /** Gone at once, with the notes about him; "Undo" brings all back. The database forgets it when that is over (GoneFilesService). */
  async remove(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.changed(member, id, { deletedAt: new Date() });
  }

  async restore(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(actorOf(member), (db) => db.brokerContact.updateMany({ where: { id, brokerId: member.userId, deletedAt: { gte: undoSince() } }, data: { deletedAt: null } }));
    if (count === 0) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
  }

  /** "Apna data Excel me download" (P4): only his own; that he did it is written down, never what was in it. */
  async everything(member: AuthMember): Promise<DiaryExport> {
    mayAdd(member);
    const secret = this.config.hashSecret;
    const mine = { where: own(member.userId), orderBy: { id: 'desc' } } as const;
    return this.database.run(actorOf(member), async (db) => {
      const contacts = await db.brokerContact.findMany({ ...mine, take: DIARY.contacts });
      const properties = await db.brokerProperty.findMany({ ...mine, take: DIARY.properties, include: { type: true, contact: { select: { nameEncrypted: true, deletedAt: true } } } });
      const notes = await db.brokerNote.findMany({ where: { ...mine.where, ...NOTE_THERE }, orderBy: mine.orderBy, take: DIARY.contacts, include: OF_NOTE });
      const files = await db.brokerFile.findMany({ where: { ...mine.where, propertyId: null }, orderBy: mine.orderBy, take: DIARY.files });
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'broker.diary_export', entityType: 'user', entityId: member.userId });
      return {
        contacts: contacts.map((c) => contactLine(secret, c)),
        properties: properties.map((p) => ({ ...openDetails(secret, p.detailsEncrypted), purpose: p.purpose, type: names(p.type), owner: p.contact && !p.contact.deletedAt ? openWords(secret, p.contact.nameEncrypted) : null, at: p.createdAt.toISOString() })),
        notes: notes.map((n) => noteLine(secret, n)),
        files: files.map((f) => ({ name: openWords(secret, f.nameEncrypted), kind: f.kind, bytes: f.bytes, at: f.createdAt.toISOString() })),
      };
    });
  }

  private async changed(member: AuthMember, id: string, data: Prisma.BrokerContactUncheckedUpdateManyInput): Promise<void> {
    const { count } = await this.database.run(actorOf(member), (db) => db.brokerContact.updateMany({ where: { id, ...own(member.userId) }, data }));
    if (count === 0) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
  }
}
