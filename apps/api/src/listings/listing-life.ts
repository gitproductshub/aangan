import type { Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';

/**
 * The life of a property (V3-3, V3-6, V3-7; Phase 3.4). Stored: what was decided and when. Expired and hidden are never stored:
 * they come from the dates here, so nothing has to run at midnight and no server that sleeps can forget one.
 */
export const LISTING_STATES = ['DRAFT', 'WAITING', 'LIVE', 'HIDDEN', 'EXPIRED', 'HELD', 'REJECTED', 'SOLD'] as const;
/** HIDDEN = the owner did not answer "still available?"; EXPIRED = its 60 days are over. One tap brings both back. HELD = hidden by Aangan (Phase 9.7). */
export type ListingState = (typeof LISTING_STATES)[number];

const DAY = 24 * 3_600_000;
const LIVE_DAYS = 60;
/** "Every 15 days: is it still available?" */
const ASK_DAYS = 15;
/** Days to answer before it is hidden. */
const ANSWER_DAYS = 3;
/** "Renew" is offered from so many days before the end. */
const RENEW_DAYS = 7;

const later = (at: Date, days: number) => new Date(at.getTime() + days * DAY);
export const liveUntil = (now: Date) => later(now, LIVE_DAYS);
/** Live from now on: approved by Super Admin, or a rented-out one put up again as it was. */
export const goesLive = (now: Date) => ({ status: 'LIVE', approvedAt: now, liveUntil: liveUntil(now), confirmedAt: now, negotiating: false, rejectReason: null }) as const;

interface Dates {
  status: string;
  liveUntil: Date | null;
  confirmedAt: Date | null;
  heldAt: Date | null;
}
export function stateOf(l: Dates, now: Date): ListingState {
  if (l.status !== 'LIVE') return l.status as ListingState;
  if (l.heldAt) return 'HELD';
  if (!l.liveUntil || !l.confirmedAt || l.liveUntil <= now) return 'EXPIRED';
  return later(l.confirmedAt, ASK_DAYS + ANSWER_DAYS) <= now ? 'HIDDEN' : 'LIVE';
}
/** The question is open: it is asked, or was not answered in time. */
export const asksNow = (l: Dates, now: Date): boolean => l.status === 'LIVE' && !l.heldAt && !!l.liveUntil && !!l.confirmedAt && l.liveUntil > now && later(l.confirmedAt, ASK_DAYS) <= now;
/** When it is hidden without an answer. */
export const hiddenFrom = (confirmedAt: Date): Date => later(confirmedAt, ASK_DAYS + ANSWER_DAYS);
export const mayRenew = (l: Dates, now: Date): boolean => l.status === 'LIVE' && !l.heldAt && !!l.liveUntil && l.liveUntil <= later(now, RENEW_DAYS);

/** The same rules as questions to the database. */
export function stateWhere(state: ListingState, now: Date): Prisma.ListingWhereInput {
  const silent = later(now, -(ASK_DAYS + ANSWER_DAYS));
  switch (state) {
    case 'LIVE':
      return { status: 'LIVE', heldAt: null, liveUntil: { gt: now }, confirmedAt: { gt: silent } };
    case 'HIDDEN':
      return { status: 'LIVE', heldAt: null, liveUntil: { gt: now }, confirmedAt: { lte: silent } };
    case 'EXPIRED':
      return { status: 'LIVE', heldAt: null, liveUntil: { lte: now } };
    case 'HELD':
      return { status: 'LIVE', heldAt: { not: null } };
    default:
      return { status: state };
  }
}
/** The state as a column of `listings l`: for counting all of them in one go. */
export const stateSql = (now: Date): Prisma.Sql =>
  Prisma.sql`CASE WHEN l.status <> 'LIVE' THEN l.status WHEN l.held_at IS NOT NULL THEN 'HELD' WHEN l.live_until <= ${now} THEN 'EXPIRED' WHEN l.confirmed_at <= ${later(now, -(ASK_DAYS + ANSWER_DAYS))} THEN 'HIDDEN' ELSE 'LIVE' END`;
export const askWhere = (now: Date): Prisma.ListingWhereInput => ({ status: 'LIVE', heldAt: null, liveUntil: { gt: now }, confirmedAt: { lte: later(now, -ASK_DAYS) } });
export const renewWhere = (now: Date): Prisma.ListingWhereInput => ({ status: 'LIVE', heldAt: null, liveUntil: { lte: later(now, RENEW_DAYS) } });
/** Has one of the free places: waiting for the check, or up (also while hidden). Drafts, refused, sold and expired ones do not. */
export const placeWhere = (now: Date): Prisma.ListingWhereInput => ({ OR: [{ status: 'WAITING' }, { status: 'LIVE', liveUntil: { gt: now } }] });
/** Everything that a decision wrote, empty again: for a draft and for a copy. */
export const UNDECIDED = { approvedAt: null, approvedLook: null, liveUntil: null, confirmedAt: null, negotiating: false, soldAt: null, heldAt: null, heldReason: null, byStaff: false, correctedAt: null } as const;

/** One number per state, 0 where there is none. */
export const perState = (rows: { state: ListingState; n: bigint }[]): Record<ListingState, number> =>
  Object.fromEntries(LISTING_STATES.map((s) => [s, Number(rows.find((r) => r.state === s)?.n ?? 0)])) as Record<ListingState, number>;

/** Up now, wherever it stands: `listings l`. */
const upSql = (now: Date): Prisma.Sql =>
  Prisma.sql`l.status = 'LIVE' AND l.deleted_at IS NULL AND NOT l.owner_away AND l.live_until > ${now} AND l.confirmed_at > ${later(now, -(ASK_DAYS + ANSWER_DAYS))}`;
/** Found by everybody who looks for a property (V3-3). The database says the same of rows of other owners (policy listings_market). */
export const openSql = (now: Date): Prisma.Sql => Prisma.sql`${upSql(now)} AND NOT l.off_website`;
/** In the Broker Network (V3-9), on the website or not (policy listings_network). */
export const networkSql = (now: Date): Prisma.Sql => Prisma.sql`${upSql(now)} AND l.id IN (SELECT o.listing_id FROM network_offers o WHERE o.ended_at IS NULL)`;
/** It can be given to somebody now; also one that is not on the website. */
export const upWhere = (now: Date): Prisma.ListingWhereInput => ({ deletedAt: null, ownerAway: false, ...stateWhere('LIVE', now) });
/** Its page opens: open, or sold not longer than 30 days ago, for the links that were sent around (V3-6). */
const SOLD_DAYS = 30;
export const pageWhere = (now: Date): Prisma.ListingWhereInput => ({
  deletedAt: null,
  ownerAway: false,
  offWebsite: false,
  OR: [stateWhere('LIVE', now), { status: 'SOLD', soldAt: { gt: later(now, -SOLD_DAYS) } }],
});
/** So many times "still available?" was left without an answer, over all properties of an owner: they stand lower in the search (V3-7). */
const LEFT_OFTEN = 3;
/** Counts it again for these owners: what they left before, and what waits without an answer now. */
export const markLow = (db: Db, owners: string[], now: Date): Promise<number> =>
  db.$executeRaw`UPDATE listings l SET low = o.low FROM (
    SELECT x.owner_id, sum(x.left_times) + count(*) FILTER (WHERE x.status = 'LIVE' AND x.deleted_at IS NULL AND (x.live_until <= ${now} OR x.confirmed_at <= ${later(now, -(ASK_DAYS + ANSWER_DAYS))})) >= ${LEFT_OFTEN} AS low
    FROM listings x WHERE x.owner_id = ANY (${owners}::uuid[]) GROUP BY 1
  ) o WHERE l.owner_id = o.owner_id AND l.status = 'LIVE' AND l.low <> o.low`;
