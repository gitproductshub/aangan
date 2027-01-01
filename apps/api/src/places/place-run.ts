import type { InThree, PaidPlace } from '@aangan/validation';
import type { Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';

/** What a payment does to a place (Phase 11.9): the same as with a plan, 24 hours before the money was looked at, then all its days. */
type Bill = Prisma.PaymentGetPayload<object>;
/** What is bought, as it stands in the bill. `ref` = the property, the project, the ad; for a shop and a broker the account. */
export interface PlaceItem {
  what: PaidPlace;
  ref: string;
  name: InThree;
  price: number;
  days: number | null;
}
export const placeOf = ({ item, userId }: Pick<Bill, 'item' | 'userId'>): PlaceItem => {
  const place = item as unknown as PlaceItem;
  // Two accounts became one: the place belongs to the one that stayed.
  return place.what === 'SHOP' || place.what === 'BROKER' ? { ...place, ref: userId } : place;
};

const DAY = 24 * 60 * 60_000;
/** The page of an event opens so long after its last day (site-events.service.ts). */
export const AFTER_EVENT_MS = 30 * DAY;

interface Run {
  until: Date | null;
  pendingId: string | null;
  keptUntil: Date | null;
}
const NONE: Run = { until: null, pendingId: null, keptUntil: null };
/** The later one of a day and now. */
const from = (until: Date | null, now: Date): Date => (until && until > now ? until : now);
const plus = (at: Date, ms: number) => new Date(at.getTime() + ms);

/** 24 hours before anybody looked at the money. It runs longer than that already: nothing has to be opened. */
export function dayOfRun(run: Run, billId: string, now: Date): Run | null {
  const until = plus(now, DAY);
  return run.until && run.until >= until ? null : { until, pendingId: billId, keptUntil: run.until && run.until > now ? run.until : null };
}
/** The money is not there: back to what it was. */
export const backOfRun = (run: Run, billId: string): Run | null => (run.pendingId === billId ? { ...NONE, until: run.keptUntil } : null);
/** The money is there: all its days, after those it had, or from the hour its 24 hours began. */
export function allOfRun(run: Run, billId: string, sentAt: Date, days: number, now: Date): { run: Run; from: Date; until: Date } {
  const own = run.pendingId === billId;
  const other = run.pendingId !== null && !own;
  const start = own ? (run.keptUntil ?? sentAt) : from(other ? run.keptUntil : run.until, now);
  const until = plus(start, days * DAY);
  // Another payment for it is still looked at: should that one not be there, these days stay.
  return { run: other ? { ...run, keptUntil: until, until: from(run.until, until) } : { ...NONE, until }, from: start, until };
}

const COLUMN = { PROPERTY: 'listingId', PROJECT: 'projectId', SHOP: 'userId', BROKER: 'userId' } as const;
type Of = { listingId: string } | { projectId: string } | { userId: string };
const spotOf = ({ what, ref }: PlaceItem): Of | null => (what === 'BANNER' || what === 'EVENT' ? null : ({ [COLUMN[what]]: ref } as Of));
const AD = { paidUntil: true, pendingId: true, keptUntil: true } as const;

async function read(db: Db, item: PlaceItem): Promise<Run & { id: string | null }> {
  const of = spotOf(item);
  if (of) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('featured'), hashtext(${item.ref}))`;
    return (await db.featuredSpot.findFirst({ where: { ...of, endedAt: null }, select: { id: true, until: true, pendingId: true, keptUntil: true } })) ?? { id: null, ...NONE };
  }
  const where = { where: { id: item.ref }, select: AD };
  const row = item.what === 'BANNER' ? await db.siteBanner.findUnique(where) : await db.siteEvent.findUnique(where);
  return row ? { id: item.ref, until: row.paidUntil, pendingId: row.pendingId, keptUntil: row.keptUntil } : { id: null, ...NONE };
}
async function write(db: Db, item: PlaceItem, old: Run & { id: string | null }, next: Run, now: Date, paid: boolean): Promise<void> {
  const of = spotOf(item);
  const { until, pendingId, keptUntil } = next;
  if (!of) {
    const change = { where: { id: item.ref }, data: { paidUntil: until, pendingId, keptUntil } };
    await (item.what === 'BANNER' ? db.siteBanner.updateMany(change) : db.siteEvent.updateMany(change));
    return;
  }
  const same = old.id !== null && ((old.until !== null && old.until > now) || old.pendingId !== null);
  if (same) await db.featuredSpot.update({ where: { id: old.id! }, data: until ? { until, pendingId, keptUntil, ...(paid && { paid }) } : { endedAt: now, pendingId, keptUntil } });
  else if (until) {
    // The one before, whose days are over, makes room for the new one.
    await db.featuredSpot.updateMany({ where: { ...of, endedAt: null }, data: { endedAt: now } });
    await db.featuredSpot.create({ data: { ...of, until, pendingId, keptUntil, paid } });
  }
}

export async function placeForADay(db: Db, bill: Bill, now: Date): Promise<void> {
  const item = placeOf(bill);
  const run = await read(db, item);
  const next = dayOfRun(run, bill.id, now);
  if (next) await write(db, item, run, next, now, false);
}
export async function placeForAll(db: Db, bill: Bill, now: Date): Promise<void> {
  const item = placeOf(bill);
  const run = await read(db, item);
  const event = item.what === 'EVENT' ? await db.siteEvent.findUnique({ where: { id: item.ref }, select: { endsAt: true } }) : null;
  const done = allOfRun(run, bill.id, bill.sentAt ?? now, item.days ?? 0, now);
  // An event stands there until it is over; its page opens a while longer.
  const next = event ? { ...NONE, until: plus(event.endsAt, AFTER_EVENT_MS) } : done.run;
  await write(db, item, run, next, now, true);
  await db.payment.update({ where: { id: bill.id }, data: { runsFrom: event ? (bill.sentAt ?? now) : done.from, runsUntil: event?.endsAt ?? done.until } });
}
export async function placeOff(db: Db, bill: Bill, now: Date): Promise<void> {
  const item = placeOf(bill);
  const run = await read(db, item);
  const next = backOfRun(run, bill.id);
  if (next) await write(db, item, run, next, now, false);
}

/** Until when the places of these payments run without a look at the money. */
export async function pendingUntil(db: Db, billIds: string[]): Promise<Map<string, Date>> {
  if (billIds.length === 0) return new Map();
  const where = { pendingId: { in: billIds } };
  const now = new Date();
  const [spots, banners, events] = [await db.featuredSpot.findMany({ where: { ...where, endedAt: null }, select: { pendingId: true, until: true } }), await db.siteBanner.findMany({ where, select: AD }), await db.siteEvent.findMany({ where, select: AD })];
  const all = [...spots, ...[...banners, ...events].map((a) => ({ pendingId: a.pendingId, until: a.paidUntil }))];
  return new Map(all.flatMap(({ pendingId, until }) => (pendingId && until && until > now ? [[pendingId, until] as const] : [])));
}
