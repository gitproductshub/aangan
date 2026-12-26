import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { DIARY, type PropertyForm, type ListingPurpose, purposeFits } from '@aangan/validation';
import { actorOf } from '../../admin/members.service.js';
import type { AuthMember } from '../../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../../common/list-page.js';
import { askedKeys } from '../../common/search-keys.js';
import { APP_CONFIG, type AppConfig } from '../../config.js';
import { DatabaseService, type Db } from '../../database/database.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { undoSince } from '../../listings/gone-files.service.js';
import { mayAdd, refuse } from '../../listings/listing-refusal.js';
import { holdDiary, keepContact } from './diary-contacts.service.js';
import { type ContactLine, contactLine, type DiaryNote, diaryFile, noteLine, OF_NOTE, OF_PROPERTY, openDetails, own, type PropertyInput, type PropertyLine, propertyLine, sealedProperty } from './diary-shapes.js';

export interface PropertyFull extends PropertyLine {
  address: string | null;
  note: string | null;
  owner: ContactLine | null;
  photos: { id: string; url: string; small: string }[];
  notes: DiaryNote[];
}
const MOST_NOTES = 200;

/**
 * "Private Property Notes / Listing" of a broker (P4; Phase 5.5): what he does not want to show yet. It is no listing: it stands in a table of its own that
 * the website, the search, the network and Super Admin's lists do not know, and the database gives it only to him.
 */
@Injectable()
export class DiaryPropertyService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(member: AuthMember, { purpose, q }: { purpose?: ListingPurpose; q?: string }, page: ListQuery): Promise<ListPage<PropertyLine>> {
    mayAdd(member);
    const secret = this.config.hashSecret;
    const keys = q ? askedKeys(secret, q) : [];
    const where: Prisma.BrokerPropertyWhereInput = { ...own(member.userId), purpose, ...(q ? (keys.length > 0 ? { searchKeys: { hasEvery: keys } } : { id: { in: [] } }) : {}) };
    return this.database.run(actorOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.brokerProperty.findMany({ where: { AND: [where, from] }, ...rest, include: OF_PROPERTY }), () => db.brokerProperty.count({ where }));
      return { ...found, items: found.items.map((row) => propertyLine(secret, row)) };
    });
  }

  async one(member: AuthMember, id: string): Promise<PropertyFull> {
    mayAdd(member);
    const secret = this.config.hashSecret;
    return this.database.run(actorOf(member), async (db) => {
      const row = await db.brokerProperty.findFirst({ where: { id, ...own(member.userId) }, include: { type: true, contact: true, files: { ...OF_PROPERTY.files, take: DIARY.photos } } });
      if (!row) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
      const notes = await db.brokerNote.findMany({ where: { ...own(member.userId), propertyId: id }, orderBy: { id: 'desc' }, take: MOST_NOTES, include: OF_NOTE });
      const { address, note } = openDetails(secret, row.detailsEncrypted);
      return {
        ...propertyLine(secret, row),
        address,
        note,
        owner: row.contact && !row.contact.deletedAt ? contactLine(secret, row.contact) : null,
        photos: row.files.map((f) => ({ id: f.id, url: diaryFile(f.id, 'big'), small: diaryFile(f.id, 'small') })),
        notes: notes.map((n) => noteLine(secret, n)),
      };
    });
  }

  async add(member: AuthMember, input: PropertyInput): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      await holdDiary(db, member.userId);
      if ((await db.brokerProperty.count({ where: own(member.userId) })) >= DIARY.properties) throw refuse('DIARY_FULL', HttpStatus.CONFLICT);
      return db.brokerProperty.create({ data: { brokerId: member.userId, ...(await this.checked(db, member, input)) }, select: { id: true } });
    });
  }

  async change(member: AuthMember, id: string, input: PropertyInput): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => this.changed(db, member, id, await this.checked(db, member, input)));
  }

  /** With its photos and notes; "Undo" brings all back. */
  async remove(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), (db) => this.changed(db, member, id, { deletedAt: new Date() }));
  }

  async restore(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(actorOf(member), (db) => db.brokerProperty.updateMany({ where: { id, brokerId: member.userId, deletedAt: { gte: undoSince() } }, data: { deletedAt: null } }));
    if (count === 0) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
  }

  private async checked(db: Db, member: AuthMember, { contactId, owner, ...input }: PropertyInput) {
    const type = await db.listEntry.findFirst({ where: { id: input.typeId, kind: 'PROPERTY' }, select: { form: true } });
    if (!type) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
    if (!purposeFits(input.purpose, (type.form ?? 'OTHER') as PropertyForm)) throw refuse('LISTING_NOT_ON_RENT', HttpStatus.CONFLICT);
    if (contactId && !(await db.brokerContact.findFirst({ where: { id: contactId, ...own(member.userId) }, select: { id: true } }))) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
    const whose = contactId ?? (owner ? (await keepContact(db, this.config.hashSecret, member.userId, { kind: 'OWNER', ...owner })).id : null);
    return { ...sealedProperty(this.config.hashSecret, input), contactId: whose };
  }

  private async changed(db: Db, member: AuthMember, id: string, data: Prisma.BrokerPropertyUncheckedUpdateManyInput): Promise<void> {
    const { count } = await db.brokerProperty.updateMany({ where: { id, ...own(member.userId) }, data });
    if (count === 0) throw refuse('DIARY_GONE', HttpStatus.NOT_FOUND);
  }
}
