import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { FILE_RULES } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { placesUsed, takePlace } from './free-listings.service.js';
import { askWhere, liveUntil, type ListingState, markLow, mayRenew, perState, renewWhere, stateOf, stateSql } from './listing-life.js';
import { mayAdd, refuse } from './listing-refusal.js';
import { MY_LINE, type ListingLine, listingLine, type ListingRow } from './listing-view.js';
import { MOST_DRAFTS, ownerLog, ownListing } from './my-listings.service.js';
import { MyPlanService } from '../plans/my-plan.service.js';
import { VideoMinutesService } from './video-minutes.service.js';

export interface MySummary {
  /** How many stand in every state, for the tabs. */
  counts: Record<ListingState, number>;
  /** Free places: used, and how many there are (null = no number for this role). */
  used: number;
  most: number | null;
  /** "Still available?" is open for these. */
  ask: ListingLine[];
  /** These end in a week, or are over: "Renew". */
  renew: ListingLine[];
  /** Not sent yet: every one has a card on Home until it is sent or deleted (owner, 25/12/2026). */
  drafts: ListingLine[];
  /** How long a video may be. */
  videoMinutes: number;
  /** So many photos in one property. */
  photos: number;
}
/** More questions at a time than this nobody reads; the next ones come when these are answered. */
const MOST_ASKED = 10;

/** What an owner does with a property that is Live (P5 Bechna, V3-6, V3-7; Phase 3.4). */
@Injectable()
export class MyLiveService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly plan: MyPlanService,
    private readonly video: VideoMinutesService,
  ) {}

  async summary(member: AuthMember): Promise<MySummary> {
    const { properties: most = null, photos = FILE_RULES.PHOTO.most, videoMinutes } = await this.plan.limits(member);
    const now = new Date();
    const mine = { ownerId: member.userId, deletedAt: null };
    return this.database.run(actorOf(member), async (db) => {
      const rows = (where: Prisma.ListingWhereInput, orderBy: Prisma.ListingOrderByWithRelationInput, take = MOST_ASKED) => db.listing.findMany({ where: { ...mine, ...where }, orderBy, take, include: MY_LINE });
      const counts = await db.$queryRaw<{ state: ListingState; n: bigint }[]>`SELECT ${stateSql(now)} AS state, count(*) AS n FROM listings l WHERE l.owner_id = ${member.userId}::uuid AND l.deleted_at IS NULL GROUP BY 1`;
      const line = (row: Parameters<typeof listingLine>[1]) => listingLine(this.config.hashSecret, row, now);
      return {
        counts: perState(counts),
        used: await placesUsed(db, member.userId),
        most,
        ask: (await rows(askWhere(now), { confirmedAt: 'asc' })).map(line),
        renew: (await rows(renewWhere(now), { liveUntil: 'asc' })).map(line),
        drafts: (await rows({ status: 'DRAFT' }, { updatedAt: 'desc' }, MOST_DRAFTS)).map(line),
        videoMinutes,
        photos: photos!,
      };
    });
  }

  /** "Yes, still available": for the next 15 days; a hidden one is seen again. */
  available(member: AuthMember, id: string): Promise<void> {
    return this.change(member, id, ['LIVE', 'HIDDEN'], () => ({ confirmedAt: new Date() }), (db) => ownerLog(db, member, 'listing.available', id), { answers: true });
  }

  /** "Offer under negotiation", or available for everybody again. */
  deal(member: AuthMember, id: string, on: boolean): Promise<void> {
    return this.change(member, id, ['LIVE', 'HIDDEN'], () => ({ negotiating: on }), (db) => ownerLog(db, member, 'listing.deal', id, { on }));
  }

  /** Sold, or rented out: gone from every list at once (V3-6). */
  sold(member: AuthMember, id: string): Promise<void> {
    return this.change(member, id, ['LIVE', 'HIDDEN', 'EXPIRED', 'HELD'], () => ({ status: 'SOLD', soldAt: new Date(), negotiating: false }), (db) => ownerLog(db, member, 'listing.sold', id), { answers: true });
  }

  /** The owner's own price (on rent also the deposit): the only thing of a Live property that changes without a new check. */
  price(member: AuthMember, id: string, { price, deposit }: { price: number; deposit?: number }): Promise<void> {
    return this.change(
      member,
      id,
      ['LIVE', 'HIDDEN'],
      (_, { purpose }) => ({ price, ...(purpose === 'RENT' && deposit !== undefined ? { deposit } : {}) }),
      (db, old) => ownerLog(db, member, 'listing.price', id, { from: Number(old.price), to: price }),
    );
  }

  /** 60 more days from today, in the last week or after the end; one that is over needs a free place again. */
  async renew(member: AuthMember, id: string): Promise<void> {
    const { properties: most = null } = await this.plan.limits(member);
    await this.change(member, id, ['LIVE', 'HIDDEN', 'EXPIRED'], (now) => ({ liveUntil: liveUntil(now), confirmedAt: now }), (db) => ownerLog(db, member, 'listing.renew', id), { answers: true, places: most });
  }

  /** `answers`: it says whether the property is still available, in time or late (V3-7); `places`: only for "Renew". */
  private async change(
    member: AuthMember,
    id: string,
    from: ListingState[],
    data: (now: Date, row: ListingRow) => Prisma.ListingUpdateManyMutationInput,
    log: (db: Db, old: ListingRow) => Promise<void>,
    { answers = false, places }: { answers?: boolean; places?: number | null } = {},
  ): Promise<void> {
    mayAdd(member);
    const now = new Date();
    await this.database.run(actorOf(member), async (db) => {
      const row = await ownListing(db, member, id);
      const state = stateOf(row, now);
      if (!from.includes(state) || (places !== undefined && !mayRenew(row, now))) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      if (places !== undefined && state === 'EXPIRED') await takePlace(db, member, places);
      const { count } = await db.listing.updateMany({ where: { id, ownerId: member.userId, status: 'LIVE', deletedAt: null }, data: { ...data(now, row), ...(answers ? { leftTimes: state === 'LIVE' ? Math.max(0, row.leftTimes - 1) : row.leftTimes + 1 } : {}) } });
      if (count === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      if (answers) await markLow(db, [member.userId], now);
      await log(db, row);
    });
  }
}
