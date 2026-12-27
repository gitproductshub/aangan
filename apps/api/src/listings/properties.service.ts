import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { LAND_FORMS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type PropertyFilter, PropertySearch } from '../search/property-search.js';
import { askedBefore } from './asked-before.js';
import { pageWhere } from './listing-life.js';
import { mayAdd, refuse } from './listing-refusal.js';
import { type Listed, type PriceStep, pricesOf, withListedBy } from './open-more.js';
import { openFull, type OpenFull, openFullOf, openLine, type OpenLine, openLineOf } from './open-view.js';

/** One card: the same as on the website, and what this member has to do with it. */
export type FoundLine = OpenLine & Listed;

export type OpenPage = OpenFull & Listed & { like: FoundLine[]; /** What it cost, the oldest first; empty as long as the price never changed. */ prices: PriceStep[]; /** This member asked about it already: his enquiry. */ asked: string | null; /** He said that something is wrong with it. */ reported: boolean; /** Stars of the person who put it up, from three ratings on. */ rating: { stars: number; n: number } | null; /** The owner gave it to a broker: he is asked (Phase 3.9). */ broker: boolean };
/** The two lists of a member's own: saved ones, and looked at. */
export type OwnList = 'saved' | 'seen';
/** "Similar properties": one row, as on the website. */
const LIKE = 3;

export const marketOf = (m: AuthMember): DbActor => ({ kind: 'member', userId: m.userId, role: m.role, market: true });

/** What this member may open: a developer only land that is for sale (P3; Phase 7.8), the others everything that is up. */
export const openTo = (m: AuthMember, now: Date): Prisma.ListingWhereInput => ({ AND: [pageWhere(now), m.role === 'DEVELOPER' ? { purpose: 'SELL', type: { form: { in: [...LAND_FORMS] } } } : {}] });

/** Finding a property (P5 Kharidna, Rent; Phase 3.6): the search, one property, the saved ones and the ones looked at. */
@Injectable()
export class PropertiesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly search: PropertySearch,
  ) {}

  async find(member: AuthMember, filter: PropertyFilter, page: ListQuery): Promise<ListPage<FoundLine>> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const found = await this.search.find(db, member.role, member.role === 'DEVELOPER' ? { ...filter, purpose: 'SELL', forms: LAND_FORMS } : filter, page, new Date());
      return { ...found, items: await this.lines(db, member, found.items.map((r) => r.id), filter.near) };
    });
  }

  async one(member: AuthMember, id: string): Promise<OpenPage> {
    mayAdd(member);
    const now = new Date();
    return this.database.run(marketOf(member), async (db) => {
      const row = await db.listing.findFirst({ where: { id, ...openTo(member, now) }, ...openFullOf(member.userId) });
      if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      const full = openFull(this.config.hashSecret, member.userId, row, now);
      const [listed] = await withListedBy(db, [full]);
      const prices = await pricesOf(db, id, full.purpose);
      const asked = await askedBefore(db, member.userId, id);
      const [contact] = await db.$queryRaw<{ broker: boolean }[]>`SELECT listing_contact(${id}::uuid) <> ${row.ownerId}::uuid AS broker`;
      const reported = await db.listingReport.count({ where: { listingId: id, fromId: member.userId } });
      const [stars] = await db.$queryRaw<{ stars: Prisma.Decimal; n: bigint }[]>`SELECT * FROM owner_rating(${id}::uuid)`;
      return { ...full, by: listed?.by ?? null, prices, asked: asked?.id ?? null, reported: reported > 0, broker: contact?.broker === true, rating: stars ? { stars: Number(stars.stars), n: Number(stars.n) } : null, like: await this.lines(db, member, await this.search.like(db, { ...full, cityId: row.cityId }, LIKE, now)) };
    });
  }

  /** Its page was opened: on top of "Recently viewed". The member's own ones are not listed there. */
  async see(member: AuthMember, id: string): Promise<void> {
    await this.put(member, 'seen', id);
  }

  async save(member: AuthMember, id: string, on: boolean): Promise<void> {
    if (on) return this.put(member, 'saved', id);
    await this.database.run(marketOf(member), (db) => db.savedListing.deleteMany({ where: { userId: member.userId, listingId: id } }));
  }

  /** The newest first; one that nobody can open any more is left out, and comes back when it is open again. */
  async own(member: AuthMember, which: OwnList, page: ListQuery): Promise<ListPage<FoundLine>> {
    mayAdd(member);
    const where = { userId: member.userId, listing: pageWhere(new Date()) };
    return this.database.run(marketOf(member), async (db) => {
      const listing = openLineOf(member.userId);
      const found =
        which === 'saved'
          ? await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.savedListing.findMany({ where: { AND: [where, from] }, ...rest, select: { id: true, listing } }), () => db.savedListing.count({ where }))
          : await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.seenListing.findMany({ where: { AND: [where, from] }, ...rest, select: { id: true, listing } }), () => db.seenListing.count({ where }));
      return { ...found, items: await withListedBy(db, found.items.map((r) => openLine(this.config.hashSecret, member.userId, r.listing))) };
    });
  }

  private async put(member: AuthMember, which: OwnList, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      const row = await db.listing.findFirst({ where: { id, ...openTo(member, new Date()) }, select: { ownerId: true } });
      if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      const mark = { userId: member.userId, listingId: id };
      if (which === 'saved') await db.savedListing.createMany({ data: mark, skipDuplicates: true });
      else if (row.ownerId !== member.userId) {
        await db.seenListing.deleteMany({ where: mark });
        await db.seenListing.createMany({ data: mark, skipDuplicates: true });
      }
    });
  }

  /** The properties of these ids, in this order. */
  async lines(db: Db, member: AuthMember, ids: string[], from?: PropertyFilter['near']): Promise<FoundLine[]> {
    if (ids.length === 0) return [];
    const rows = await db.listing.findMany({ where: { id: { in: ids } }, ...openLineOf(member.userId) });
    return withListedBy(db, ids.flatMap((id) => rows.filter((r) => r.id === id).map((r) => openLine(this.config.hashSecret, member.userId, r, from))));
  }
}
