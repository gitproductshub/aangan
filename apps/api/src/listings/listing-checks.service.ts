import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { FILE_RULES } from '@aangan/validation';
import { actorOf, withTests } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { PhotoHint } from '../files/photo-look.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { type AdminListingLine, AdminListingsService, THERE } from './admin-listings.service.js';
import type { DoubleSign } from './listing-doubles.service.js';
import { type ListingFile, listingFile, STILL_THERE } from './listing-files.js';
import { aanganLog, TITLE, titleOf } from './listing-log.js';
import { refuse } from './listing-refusal.js';

/** Two properties that look like one, and why. */
export interface DoubleLine {
  id: string;
  at: string;
  signs: DoubleSign[];
  /** So many photos are the same. */
  photos: number;
  /** The older one first. */
  pair: [AdminListingLine, AdminListingLine];
  /** Both are of one member and for the same purpose: they can become one. */
  join: boolean;
}
/** A property with photos that the computer finds too small, dark or out of focus, or a video of a few seconds. */
export interface PoorPhotos {
  id: string;
  listing: AdminListingLine;
  files: (ListingFile & { hints: PhotoHint[] })[];
}
export interface CheckNumbers {
  doubles: number;
  photos: number;
}

const UP = { status: { in: ['WAITING', 'LIVE'] }, offWebsite: false, ...THERE } satisfies Prisma.ListingWhereInput;
export const OPEN_PAIR = { outcome: null, first: UP, second: UP } satisfies Prisma.ListingDoubleWhereInput;
const POOR_FILE = { ...STILL_THERE, NOT: { hints: { isEmpty: true } }, fineAt: null } satisfies Prisma.ListingFileWhereInput;
export const POOR = { ...UP, files: { some: POOR_FILE } } satisfies Prisma.ListingWhereInput;

/**
 * What the computer found, for a person to decide (P7 "Fake aur duplicate listing ki jaanch", "Photo / video ki quality check"; Phase 9.8). Runs as the one who
 * works: the database opens only what "Check properties" is about, and never one that a broker keeps off the website.
 */
@Injectable()
export class ListingChecksService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly listings: AdminListingsService,
    private readonly live: LiveEvents,
  ) {}

  numbers(by: AuthMember): Promise<CheckNumbers> {
    return this.database.run(actorOf(by), async (db) => ({ doubles: await db.listingDouble.count({ where: OPEN_PAIR }), photos: await db.listing.count({ where: POOR }) }));
  }

  /** The first found first; `of`: only the pairs of one property (its page, also of a test account). */
  doubles(by: AuthMember, page: ListQuery, of?: string): Promise<ListPage<DoubleLine>> {
    const where: Prisma.ListingDoubleWhereInput = { ...OPEN_PAIR, ...(of && { OR: [{ firstId: of }, { secondId: of }] }) };
    return this.database.run(of ? withTests(by) : actorOf(by), async (db) => {
      const found = await readListPage(by.role, page, 'asc', ({ where: from, ...rest }) => db.listingDouble.findMany({ where: { AND: [where, from] }, ...rest }), () => db.listingDouble.count({ where }));
      const lines = await this.listings.lines(db, by, found.items.flatMap((d) => [d.firstId, d.secondId]));
      return {
        ...found,
        items: found.items.flatMap((d) => {
          const [first, second] = [lines.get(d.firstId), lines.get(d.secondId)];
          if (!first || !second) return [];
          return [{ id: d.id, at: d.createdAt.toISOString(), signs: d.signs as DoubleSign[], photos: d.photos, pair: [first, second] as [AdminListingLine, AdminListingLine], join: first.owner.id === second.owner.id && first.purpose === second.purpose }];
        }),
      };
    });
  }

  photos(by: AuthMember, page: ListQuery): Promise<ListPage<PoorPhotos>> {
    return this.database.run(actorOf(by), async (db) => {
      const found = await readListPage(
        by.role,
        page,
        'asc',
        ({ where: from, ...rest }) => db.listing.findMany({ where: { AND: [POOR, from] }, ...rest, select: { id: true, files: { where: POOR_FILE, orderBy: [{ kind: 'asc' }, { position: 'asc' }] } } }),
        () => db.listing.count({ where: POOR }),
      );
      const lines = await this.listings.lines(db, by, found.items.map((l) => l.id));
      return {
        ...found,
        items: found.items.flatMap(({ id, files }) => {
          const listing = lines.get(id);
          return listing ? [{ id, listing, files: files.map((f) => ({ ...listingFile(this.config.hashSecret, f), hints: f.hints as PhotoHint[] })) }] : [];
        }),
      };
    });
  }

  /** Two different ones: the pair never comes back. */
  async different(by: AuthMember, id: string): Promise<void> {
    await this.database.run(withTests(by), async (db) => {
      const pair = await this.open(db, id);
      await this.close(db, by, id, 'DIFFERENT');
      await aanganLog(db, by, 'listing.not_double', pair.second.ownerId, pair.second, null, { other: titleOf(pair.first) });
    });
    this.live.tell(by.userId, 'approvals');
  }

  /** One of the two is taken down; its owner reads why. */
  async remove(by: AuthMember, id: string, listingId: string, reason: string): Promise<void> {
    await this.database.run(withTests(by), async (db) => {
      const pair = await this.open(db, id);
      if (listingId !== pair.firstId && listingId !== pair.secondId) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
    });
    await this.listings.decideOne(by, listingId, 'reject', reason);
    await this.database.run(withTests(by), (db) => this.close(db, by, id, 'REMOVED'));
  }

  /** Two of the same member become one: photos, hearts and questions of the other go to the one that stays, then the other is taken down. */
  async join(by: AuthMember, id: string, stays: string, reason: string): Promise<{ photos: number }> {
    const { owner, photos } = await this.database.run(withTests(by), async (db) => {
      const pair = await this.open(db, id);
      if (stays !== pair.firstId && stays !== pair.secondId) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      const [from, to] = stays === pair.firstId ? [pair.second, pair.first] : [pair.first, pair.second];
      const [row] = await db.$queryRaw<{ n: number | null }[]>`SELECT app_join_listings(${from.id}::uuid, ${stays}::uuid, ${FILE_RULES.PHOTO.most}::int) AS n`;
      if (typeof row?.n !== 'number') throw refuse('LISTINGS_NOT_ONE', HttpStatus.CONFLICT);
      await this.close(db, by, id, 'JOINED');
      const { count } = await db.listing.updateMany({
        where: { id: from.id, status: { in: ['WAITING', 'LIVE'] } },
        data: { status: 'REJECTED', rejectReason: reason, approvedLook: null, liveUntil: null, confirmedAt: null, negotiating: false, heldAt: null, heldReason: null },
      });
      if (count === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      if (row.n > 0) await db.listing.updateMany({ where: { id: stays }, data: { correctedAt: new Date() } });
      await aanganLog(db, by, 'listing.join', from.ownerId, to, reason, { from: titleOf(from), photos: row.n });
      return { owner: from.ownerId, photos: row.n };
    });
    this.live.tell(owner, 'listings');
    this.live.tell(by.userId, 'approvals');
    return { photos };
  }

  /** Looked at: these photos are good enough. */
  async fine(by: AuthMember, listingId: string): Promise<void> {
    await this.database.run(withTests(by), async (db) => {
      const row = await this.up(db, listingId);
      const { count } = await db.listingFile.updateMany({ where: { listingId, ...POOR_FILE }, data: { fineAt: new Date() } });
      if (count === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      await aanganLog(db, by, 'listing.photos_fine', row.ownerId, row, null);
    });
    this.live.tell(by.userId, 'approvals');
  }

  /** A wrong or bad photo comes out of the property. The last one stays: a property without a photo is taken down as a whole. */
  async removeFile(by: AuthMember, listingId: string, fileId: string, reason: string): Promise<void> {
    const owner = await this.database.run(withTests(by), async (db) => {
      const row = await this.up(db, listingId);
      const file = await db.listingFile.findFirst({ where: { id: fileId, listingId, kind: { in: ['PHOTO', 'VIDEO'] }, ...STILL_THERE }, select: { kind: true } });
      if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
      if (file.kind === 'PHOTO' && (await db.listingFile.count({ where: { listingId, kind: 'PHOTO', ...STILL_THERE } })) === 1) throw refuse('LAST_PHOTO', HttpStatus.CONFLICT);
      const now = new Date();
      await db.listingFile.updateMany({ where: { id: fileId, ...STILL_THERE }, data: { deletedAt: now } });
      await db.listing.updateMany({ where: { id: listingId }, data: { correctedAt: now } });
      await aanganLog(db, by, 'listing.photo_remove', row.ownerId, row, reason);
      return row.ownerId;
    });
    this.live.tell(owner, 'listings');
    this.live.tell(by.userId, 'approvals');
  }

  private async up(db: Db, id: string) {
    const row = await db.listing.findFirst({ where: { id, ...UP }, select: { id: true, ownerId: true, ...TITLE } });
    if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  /** Two of the team at the same moment go one after the other. */
  private async open(db: Db, id: string) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('double'), hashtext(${id}))`;
    const one = { select: { id: true, ownerId: true, ...TITLE } } as const;
    const pair = await db.listingDouble.findFirst({ where: { id, ...OPEN_PAIR }, include: { first: one, second: one } });
    if (!pair) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
    return pair;
  }

  private async close(db: Db, by: AuthMember, id: string, outcome: 'DIFFERENT' | 'REMOVED' | 'JOINED'): Promise<void> {
    await db.listingDouble.updateMany({ where: { id, outcome: null }, data: { outcome, decidedAt: new Date(), decidedBy: by.userId } });
  }
}
