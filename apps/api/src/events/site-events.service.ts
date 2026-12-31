import { buffer } from 'node:stream/consumers';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { EventKind } from '@aangan/validation';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { fileKey } from '../files/file-links.js';
import { previewPhoto } from '../files/photo.js';
import { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';
import { EVENT_ROW, type EventFull, eventFull, type EventLine, eventLine, eventPage } from './event-view.js';

/** Of these the start page shows the next ones: one row of the locked design. */
const ON_HOME = 3;
/** A link that was sent around still opens so long after the last day. */
const AFTER_MS = 30 * 24 * 3_600_000;
const MOST_PAGES = 1000;
const VISITOR = { kind: 'visitor' } as const;

/** Page "Events" of the website (P1 "Events / Expo aur seminar ki list"; Phase 10.13). The same for everybody. */
@Injectable()
export class SiteEventsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly database: DatabaseService,
  ) {}

  /** What runs now or comes, the next one first; 20 on a page. */
  list(page: ListQuery, kind?: EventKind): Promise<ListPage<EventLine>> {
    return this.database.run(VISITOR, async (db) => {
      const found = await eventPage(db, null, page, Prisma.sql`${coming()} ${kind ? Prisma.sql`AND e.kind = ${kind}` : Prisma.empty}`);
      return { ...found, items: found.items.map((e) => eventLine(this.config.hashSecret, e)) };
    });
  }

  /** The next ones, for the start page: one question to the database. */
  async next(db: Db): Promise<EventLine[]> {
    const rows = await db.siteEvent.findMany({ where: { shown: true, deletedAt: null, endsAt: { gt: new Date() } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: ON_HOME, include: EVENT_ROW });
    return rows.map((e) => eventLine(this.config.hashSecret, e));
  }

  async one(id: string): Promise<EventFull> {
    return eventFull(this.config.hashSecret, await this.open(id));
  }

  /** Its photo for WhatsApp and others, when somebody sends the link around. */
  async preview(id: string): Promise<Buffer> {
    const { photoId } = await this.open(id);
    const file = photoId && (await this.storage?.get(fileKey(photoId, 'big')));
    if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
    return previewPhoto(await buffer(file.body));
  }

  /** For the sitemap. */
  pages(): Promise<{ id: string; at: string }[]> {
    return this.database.run(VISITOR, async (db) => (await db.siteEvent.findMany({ where: { shown: true, deletedAt: null, endsAt: { gt: new Date() } }, orderBy: { id: 'desc' }, take: MOST_PAGES, select: { id: true, updatedAt: true } })).map((e) => ({ id: e.id, at: e.updatedAt.toISOString() })));
  }

  private async open(id: string) {
    const row = await this.database.run(VISITOR, (db) => db.siteEvent.findFirst({ where: { id, shown: true, deletedAt: null, endsAt: { gt: new Date(Date.now() - AFTER_MS) } }, include: EVENT_ROW }));
    if (!row) throw refuse('EVENT_GONE', HttpStatus.NOT_FOUND);
    return row;
  }
}
/** `site_events e`: on the website, and not over. */
const coming = () => Prisma.sql`e.shown AND e.deleted_at IS NULL AND e.ends_at > ${new Date()}`;
