import type { Readable } from 'node:stream';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { EventKind, InThree } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { FileKeeper } from '../listings/file-keeper.service.js';
import { GoneFilesService, undoSince } from '../listings/gone-files.service.js';
import { AFTER_EVENT_MS } from '../places/place-run.js';
import { type EventFull, eventFull, eventPage } from './event-view.js';

export const EVENT_TABS = ['next', 'over'] as const;
export type EventTab = (typeof EVENT_TABS)[number];
export interface EventInput {
  kind: EventKind;
  title: InThree;
  about: InThree;
  by: string | null;
  cityId: string | null;
  place: string | null;
  startsAt: string;
  endsAt: string;
  link: string | null;
}
export interface AdminEvent extends EventFull {
  cityId: string | null;
  shown: boolean;
  /** A member pays for it (Phase 11.9), and until when he has; null = Aangan's own. */
  paid: { by: string; until: string | null } | null;
}
export interface EventNumbers {
  next: number;
  over: number;
}

/** His own, and those of members that he said yes to. */
const MINE = { deletedAt: null, OR: [{ ownerId: null }, { ask: 'YES' }] } satisfies Prisma.SiteEventWhereInput;
const data = ({ title, about, by, startsAt, endsAt, ...rest }: EventInput) => ({ ...rest, titleEn: title.en, titleHi: title.hi, titleGu: title.gu, aboutEn: about.en, aboutHi: about.hi, aboutGu: about.gu, byName: by, startsAt: new Date(startsAt), endsAt: new Date(endsAt) });

/** Super Admin > Events (P1 "Event aur expo management", "seminar events"; Phase 10.13): what stands on the page "Events" of the website. */
@Injectable()
export class AdminEventsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly keeper: FileKeeper,
    private readonly gone: GoneFilesService,
  ) {}

  list(admin: AuthMember, tab: EventTab, page: ListQuery): Promise<ListPage<AdminEvent>> {
    const now = new Date();
    return this.database.run(actorOf(admin), async (db) => {
      const found = await eventPage(db, admin.role, page, Prisma.sql`e.deleted_at IS NULL AND (e.owner_id IS NULL OR e.ask = 'YES') AND e.ends_at ${tab === 'over' ? Prisma.sql`<=` : Prisma.sql`>`} ${now}`, tab === 'over');
      return { ...found, items: found.items.map((e) => ({ ...eventFull(this.config.hashSecret, e), cityId: e.cityId, shown: e.shown, paid: e.owner && { by: e.owner.fullName, until: e.paidUntil && e.paidUntil > now ? (e.pendingId ? e.paidUntil : e.endsAt).toISOString() : null } })) };
    });
  }

  numbers(admin: AuthMember): Promise<EventNumbers> {
    const now = new Date();
    return this.database.run(actorOf(admin), async (db) => ({ next: await db.siteEvent.count({ where: { ...MINE, endsAt: { gt: now } } }), over: await db.siteEvent.count({ where: { ...MINE, endsAt: { lte: now } } }) }));
  }

  /** Off until he switches it on: its photo comes after it. */
  add(admin: AuthMember, input: EventInput): Promise<{ id: string }> {
    return this.database.run(actorOf(admin), async (db) => {
      await this.city(db, input.cityId);
      const { id } = await db.siteEvent.create({ data: data(input), select: { id: true } });
      await this.log(db, admin, 'event.add', id, input.title.en);
      return { id };
    });
  }

  async change(admin: AuthMember, id: string, input: EventInput): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const before = await this.one(db, id);
      if (input.cityId !== before.cityId) await this.city(db, input.cityId);
      // Paid for until it is over: with another last day that one moves too.
      const paidUntil = before.paidUntil && !before.pendingId ? { paidUntil: new Date(Date.parse(input.endsAt) + AFTER_EVENT_MS) } : {};
      await db.siteEvent.update({ where: { id }, data: { ...data(input), ...paidUntil } });
      await this.log(db, admin, 'event.change', id, input.title.en, before.titleEn);
    });
  }

  /** The request body is the picture itself; the one before leaves the storage. */
  async photo(admin: AuthMember, id: string, body: Readable): Promise<void> {
    await this.database.run(actorOf(admin), (db) => this.one(db, id));
    const photoId = await this.keeper.keepPicture(body, 'AD');
    const before = await this.database
      .run(actorOf(admin), async (db) => {
        const row = await this.one(db, id);
        await db.siteEvent.update({ where: { id }, data: { photoId } });
        await this.log(db, admin, 'event.photo', id, row.titleEn);
        return row.photoId;
      })
      .catch(async (error: unknown) => {
        await this.gone.takeAway(photoId, 'PHOTO');
        throw error;
      });
    if (before) await this.gone.takeAway(before, 'PHOTO');
  }

  async show(admin: AuthMember, id: string, shown: boolean): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const row = await this.one(db, id);
      if (row.shown === shown) return;
      await db.siteEvent.update({ where: { id }, data: { shown } });
      await this.log(db, admin, shown ? 'event.on' : 'event.off', id, row.titleEn);
    });
  }

  /** Gone from the website at once; "Undo" brings it back, then its photo leaves the storage too. */
  async remove(admin: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const { titleEn } = await this.one(db, id);
      await db.siteEvent.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.log(db, admin, 'event.remove', id, titleEn);
    });
  }

  async restore(admin: AuthMember, id: string): Promise<void> {
    await this.database.run(actorOf(admin), async (db) => {
      const { count } = await db.siteEvent.updateMany({ where: { id, deletedAt: { gt: undoSince() } }, data: { deletedAt: null } });
      if (count === 0) throw new NotFoundException();
      await this.log(db, admin, 'event.restore', id, (await this.one(db, id)).titleEn);
    });
  }

  private async city(db: Db, id: string | null): Promise<void> {
    if (id && !(await db.listEntry.findFirst({ where: { id, kind: 'CITY', hiddenAt: null }, select: { id: true } }))) throw new NotFoundException();
  }

  private async one(db: Db, id: string) {
    const row = await db.siteEvent.findFirst({ where: { id, ...MINE }, select: { titleEn: true, photoId: true, shown: true, cityId: true, paidUntil: true, pendingId: true } });
    if (!row) throw new NotFoundException();
    return row;
  }

  private log(db: Db, admin: AuthMember, action: AuditAction, entityId: string, to: string, from = to): Promise<void> {
    return writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action, entityType: 'site_event', entityId, details: { from, to } });
  }
}
