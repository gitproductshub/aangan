import { Prisma } from '../generated/prisma/client.js';

/**
 * The life of a property (V3-3, V3-6, V3-7; Phase 3.4). Stored: what was decided and when. Expired and hidden are never stored:
 * they come from the dates here, so nothing has to run at midnight and no server that sleeps can forget one.
 */
export const LISTING_STATES = ['DRAFT', 'WAITING', 'LIVE', 'HIDDEN', 'EXPIRED', 'REJECTED', 'SOLD'] as const;
/** HIDDEN = the owner did not answer "still available?"; EXPIRED = its 60 days are over. One tap brings both back. */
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
}
export function stateOf(l: Dates, now: Date): ListingState {
  if (l.status !== 'LIVE') return l.status as ListingState;
  if (!l.liveUntil || !l.confirmedAt || l.liveUntil <= now) return 'EXPIRED';
  return later(l.confirmedAt, ASK_DAYS + ANSWER_DAYS) <= now ? 'HIDDEN' : 'LIVE';
}
/** The question is open: it is asked, or was not answered in time. */
export const asksNow = (l: Dates, now: Date): boolean => l.status === 'LIVE' && !!l.liveUntil && !!l.confirmedAt && l.liveUntil > now && later(l.confirmedAt, ASK_DAYS) <= now;
/** When it is hidden without an answer. */
export const hiddenFrom = (confirmedAt: Date): Date => later(confirmedAt, ASK_DAYS + ANSWER_DAYS);
export const mayRenew = (l: Dates, now: Date): boolean => l.status === 'LIVE' && !!l.liveUntil && l.liveUntil <= later(now, RENEW_DAYS);

/** The same rules as questions to the database. */
export function stateWhere(state: ListingState, now: Date): Prisma.ListingWhereInput {
  const silent = later(now, -(ASK_DAYS + ANSWER_DAYS));
  switch (state) {
    case 'LIVE':
      return { status: 'LIVE', liveUntil: { gt: now }, confirmedAt: { gt: silent } };
    case 'HIDDEN':
      return { status: 'LIVE', liveUntil: { gt: now }, confirmedAt: { lte: silent } };
    case 'EXPIRED':
      return { status: 'LIVE', liveUntil: { lte: now } };
    default:
      return { status: state };
  }
}
/** The state as a column of `listings l`: for counting all of them in one go. */
export const stateSql = (now: Date): Prisma.Sql =>
  Prisma.sql`CASE WHEN l.status <> 'LIVE' THEN l.status WHEN l.live_until <= ${now} THEN 'EXPIRED' WHEN l.confirmed_at <= ${later(now, -(ASK_DAYS + ANSWER_DAYS))} THEN 'HIDDEN' ELSE 'LIVE' END`;
export const askWhere = (now: Date): Prisma.ListingWhereInput => ({ status: 'LIVE', liveUntil: { gt: now }, confirmedAt: { lte: later(now, -ASK_DAYS) } });
export const renewWhere = (now: Date): Prisma.ListingWhereInput => ({ status: 'LIVE', liveUntil: { lte: later(now, RENEW_DAYS) } });
/** Has one of the free places: waiting for the check, or up (also while hidden). Drafts, refused, sold and expired ones do not. */
export const placeWhere = (now: Date): Prisma.ListingWhereInput => ({ OR: [{ status: 'WAITING' }, { status: 'LIVE', liveUntil: { gt: now } }] });
/** Everything that a decision wrote, empty again: for a draft and for a copy. */
export const UNDECIDED = { approvedAt: null, approvedLook: null, liveUntil: null, confirmedAt: null, negotiating: false, soldAt: null } as const;

/** One number per state, 0 where there is none. */
export const perState = (rows: { state: ListingState; n: bigint }[]): Record<ListingState, number> =>
  Object.fromEntries(LISTING_STATES.map((s) => [s, Number(rows.find((r) => r.state === s)?.n ?? 0)])) as Record<ListingState, number>;
