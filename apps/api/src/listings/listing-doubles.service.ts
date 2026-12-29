import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { timeId } from '../common/crypto.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { fileKey } from '../files/file-links.js';
import { type PhotoHint, photoLook, videoHints } from '../files/photo-look.js';
import { Prisma } from '../generated/prisma/client.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';
import { whole } from './file-keeper.service.js';

const MINUTE = 60_000;
/** So many at a time; the rest a minute later. */
const AT_ONCE = 40;
/** One property with more look-alikes than this is not looked at any closer by more lines. */
const MOST = 10;
/** The small picture of a photo is never bigger. */
const SMALL_BYTES = 2_000_000;
const WHY = { kind: 'system', reason: 'compare properties' } as const;

/** PHOTO = the same photo in both; OWNER = the same member, so the same phone number, with the same kind of property; ALIKE = somebody else's with the same place, size and price. */
export type DoubleSign = 'PHOTO' | 'OWNER' | 'ALIKE';
interface Alike {
  id: string;
  photos: number;
  same: boolean;
  alike: boolean;
}

/**
 * Looks at every property that is sent or up (P1 "Fake / duplicate", P7 "Listing"; Phase 9.8): first its photos, then whether another one looks the same.
 * It only writes down what it found; a person decides. Runs by itself every minute. What a broker keeps off the website
 * is not part of it, neither as the one nor as the other (Part 9 rule 8).
 */
@Injectable()
export class ListingDoublesService implements OnModuleDestroy {
  private readonly logger = new Logger('ListingDoubles');
  private timer: NodeJS.Timeout | undefined;
  private work: Promise<void> | undefined;

  constructor(
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly database: DatabaseService,
  ) {}

  /** Called once the server listens (main.ts). */
  start(): void {
    this.timer = setInterval(() => void this.run().catch((error: unknown) => this.logger.warn(`properties could not be compared: ${error instanceof Error ? error.message : 'unknown error'}`)), MINUTE);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** One after the other, also when several ask at the same time. */
  run(): Promise<void> {
    const mine = (this.work ?? Promise.resolve()).catch(() => undefined).then(() => this.once());
    this.work = mine;
    return mine;
  }

  private async once(): Promise<void> {
    await this.photos();
    const open = await this.database.run(WHY, (db) =>
      db.listing.findMany({
        where: { comparedAt: null, status: { in: ['WAITING', 'LIVE'] }, deletedAt: null, files: { none: { lookedAt: null, deletedAt: null, inStorage: true, kind: { not: 'PDF' } } } },
        orderBy: { id: 'asc' },
        select: { id: true, isTest: true, offWebsite: true },
        take: AT_ONCE,
      }),
    );
    for (const listing of open) await this.database.run(WHY, (db) => this.compare(db, listing));
  }

  private async photos(): Promise<void> {
    if (!this.storage) return;
    const files = await this.database.run(WHY, (db) =>
      db.listingFile.findMany({
        where: { lookedAt: null, deletedAt: null, inStorage: true, kind: { not: 'PDF' }, listing: { status: { in: ['WAITING', 'LIVE'] }, deletedAt: null } },
        orderBy: { id: 'asc' },
        select: { id: true, kind: true, width: true, height: true, seconds: true },
        take: AT_ONCE,
      }),
    );
    for (const file of files) {
      const found = file.kind === 'VIDEO' ? { look: null, hints: videoHints(file.seconds) } : await this.photo(file);
      if (found) await this.database.run(WHY, (db) => db.listingFile.updateMany({ where: { id: file.id }, data: { ...found, lookedAt: new Date() } }));
    }
  }

  /** null = the storage does not answer now: tried again later. One that cannot be read has nothing to say. */
  private async photo(file: { id: string; width: number | null; height: number | null }): Promise<{ look: bigint | null; hints: PhotoHint[] } | null> {
    const kept = await this.storage?.get(fileKey(file.id, 'small')).catch(() => undefined);
    if (kept === undefined) return null;
    const nothing = { look: null, hints: [] };
    return kept ? photoLook(await whole(kept.body, SMALL_BYTES), file).catch(() => nothing) : nothing;
  }

  /** What nobody decided yet is written anew; a pair that was called "not the same" stays decided. */
  private async compare(db: Db, listing: { id: string; isTest: boolean; offWebsite: boolean }): Promise<void> {
    const { id } = listing;
    const found = listing.offWebsite ? [] : await this.alike(db, id);
    const pairs = found.map((o) => ({ ...(o.id < id ? { firstId: o.id, secondId: id } : { firstId: id, secondId: o.id }), photos: Math.min(o.photos, 99), signs: [...(o.photos > 0 ? ['PHOTO'] : []), ...(o.same ? ['OWNER'] : []), ...(o.alike ? ['ALIKE'] : [])] }));
    await db.listingDouble.deleteMany({ where: { outcome: null, OR: [{ firstId: id }, { secondId: id }], NOT: { OR: pairs.map(({ firstId, secondId }) => ({ firstId, secondId })) } } });
    for (const { firstId, secondId, ...pair } of pairs) {
      const there = await db.listingDouble.updateMany({ where: { firstId, secondId, outcome: null }, data: pair });
      if (there.count === 0) await db.listingDouble.createMany({ data: [{ id: timeId(), firstId, secondId, ...pair, isTest: listing.isTest }], skipDuplicates: true });
    }
    await db.listing.updateMany({ where: { id }, data: { comparedAt: new Date() } });
  }

  /** A developer sells many plots that are alike: his own are never compared with each other. */
  private alike(db: Db, id: string): Promise<Alike[]> {
    const part = (shift: number) => Prisma.sql`((t.look >> ${Prisma.raw(String(shift))}) & 65535) = ((m.look >> ${Prisma.raw(String(shift))}) & 65535)`;
    return db.$queryRaw<Alike[]>`
      WITH me AS (SELECT l.*, u.role FROM listings l JOIN users u ON u.id = l.owner_id WHERE l.id = ${id}::uuid),
      twins AS (
        SELECT t.listing_id AS id, count(DISTINCT m.id)::int AS photos FROM listing_files m JOIN listing_files t ON t.look IS NOT NULL AND t.deleted_at IS NULL
          AND (${part(48)} OR ${part(32)} OR ${part(16)} OR (t.look & 65535) = (m.look & 65535)) AND bit_count((t.look # m.look)::bit(64)) <= 3
        WHERE m.listing_id = ${id}::uuid AND m.look IS NOT NULL AND m.deleted_at IS NULL AND t.listing_id <> m.listing_id GROUP BY 1
      )
      SELECT o.id::text, COALESCE(t.photos, 0) AS photos,
        o.owner_id = me.owner_id AND o.type_id = me.type_id AND o.purpose = me.purpose AND p.place AND o.bhk IS NOT DISTINCT FROM me.bhk AND o.unit = me.unit AND o.size BETWEEN me.size * 0.95 AND me.size * 1.05 AS same,
        o.owner_id <> me.owner_id AND o.type_id = me.type_id AND o.purpose = me.purpose AND p.place AND o.bhk IS NOT DISTINCT FROM me.bhk AND o.floor IS NOT DISTINCT FROM me.floor AND o.unit = me.unit
          AND o.size BETWEEN me.size * 0.98 AND me.size * 1.02 AND o.price BETWEEN me.price * 0.95 AND me.price * 1.05 AS alike
      FROM me JOIN listings o ON o.id <> me.id AND o.is_test = me.is_test AND o.deleted_at IS NULL AND NOT o.off_website
        AND (o.status = 'WAITING' OR (o.status = 'LIVE' AND (o.held_at IS NOT NULL OR o.live_until > now())))
      LEFT JOIN twins t ON t.id = o.id
      CROSS JOIN LATERAL (SELECT CASE WHEN me.area_id IS NOT NULL THEN o.area_id = me.area_id ELSE lower(o.area_text) = lower(me.area_text) END IS TRUE AS place) p
      WHERE NOT (me.role = 'DEVELOPER' AND o.owner_id = me.owner_id) AND (
        t.id IS NOT NULL OR (o.type_id = me.type_id AND o.purpose = me.purpose AND p.place AND o.bhk IS NOT DISTINCT FROM me.bhk AND o.unit = me.unit AND o.size BETWEEN me.size * 0.95 AND me.size * 1.05
          AND (o.owner_id = me.owner_id OR (o.floor IS NOT DISTINCT FROM me.floor AND o.size BETWEEN me.size * 0.98 AND me.size * 1.02 AND o.price BETWEEN me.price * 0.95 AND me.price * 1.05))))
      ORDER BY 2 DESC, 3 DESC, 1 LIMIT ${MOST}`;
  }
}
