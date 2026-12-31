import { createHash } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';

const INDIA_MS = 5.5 * 3_600_000;
const DAY_MS = 24 * 3_600_000;
/** The end of the day in India, so many days from now. */
export const lastMoment = (days: number, now = Date.now()): Date => new Date((Math.floor((now + INDIA_MS) / DAY_MS) + days + 1) * DAY_MS - INDIA_MS - 1);
/** "2027-02-24": how the change log keeps a day. */
export const dayOf = (at: Date): string => new Date(at.getTime() + INDIA_MS).toISOString().slice(0, 10);

export const nowWhere = (now = new Date()) => ({ endedAt: null, until: { gt: now } }) as const satisfies Prisma.FeaturedSpotWhereInput;

/** These few of all, other ones every day, so that each one has its turn. */
export function todays(ids: string[], most: number, now = Date.now()): string[] {
  const place = (id: string) => createHash('sha256').update(`${id} ${dayOf(new Date(now))}`).digest('hex');
  return ids.map((id) => ({ id, at: place(id) })).sort((a, b) => (a.at < b.at ? -1 : 1)).slice(0, most).map(({ id }) => id);
}
