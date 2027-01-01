import type { PlanTerms } from '@aangan/validation';
import type { Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { placeForADay, placeForAll, placeOff } from '../places/place-run.js';
import { PROVISIONAL_MS, rankOf, startOf } from './plan-days.js';

/** What a payment does for the member (V5-18), whoever says that the money is there: Super Admin, or later the payment company. */
export type Bill = Prisma.PaymentGetPayload<object>;
const DAY = 24 * 60 * 60_000;
/** V5-18: "more than 2 not found": from the third on no plan runs before the money was seen. */
const MAY_MISS = 2;

/** One after the other for one member: two taps, or two phones, never open two plans. */
export const alone = (db: Db, userId: string) => db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`payments:${userId}`}, 0))`;

/** His plans that run or are still to come. */
const plansOf = (db: Db, userId: string, now: Date) => db.subscription.findMany({ where: { userId, state: { not: 'OFF' }, endsAt: { gt: now } }, select: { id: true, tier: true, state: true, startsAt: true, endsAt: true, paymentId: true } });
export const beginOf = async (db: Db, bill: Bill, now: Date): Promise<Date> => startOf(bill.tier ?? '', await plansOf(db, bill.userId, now), now);

/** Payments of him that were not there, since the last one that was. */
export async function trusted(db: Db, userId: string): Promise<boolean> {
  const last = await db.payment.findFirst({ where: { userId, state: 'PAID' }, orderBy: { decidedAt: 'desc' }, select: { decidedAt: true } });
  return (await db.payment.count({ where: { userId, state: 'REFUSED', ...(last?.decidedAt && { decidedAt: { gt: last.decidedAt } }) } })) <= MAY_MISS;
}

/** With a plan the account is open like every other: the demo is over, or behind him. */
async function openAccount(db: Db, userId: string): Promise<void> {
  await db.user.updateMany({ where: { id: userId, status: { in: ['DEMO', 'DEMO_EXPIRED'] } }, data: { status: 'ACTIVE' } });
  // Suspended meanwhile: so it opens later.
  await db.user.updateMany({ where: { id: userId, statusBeforeHold: { in: ['DEMO', 'DEMO_EXPIRED'] } }, data: { statusBeforeHold: 'ACTIVE' } });
}

/** 24 hours of the plan before the money was looked at. When the plan of now runs longer than that, nothing has to be opened. */
async function planForADay(db: Db, bill: Bill, now: Date): Promise<void> {
  const startsAt = await beginOf(db, bill, now);
  const endsAt = new Date(now.getTime() + PROVISIONAL_MS);
  if (startsAt >= endsAt) return;
  await db.subscription.create({ data: { ...planOf(bill), state: 'PROVISIONAL', startsAt, endsAt } });
  if (startsAt <= now) await openAccount(db, bill.userId);
}

/**
 * The money is there: the plan for all its days, from the hour its 24 hours began, or from now. A smaller plan that he had loses nothing: what was left of it
 * goes on after this one.
 */
async function planForAll(db: Db, bill: Bill, now: Date): Promise<void> {
  const plans = await plansOf(db, bill.userId, now);
  const day = await db.subscription.findFirst({ where: { paymentId: bill.id, state: 'PROVISIONAL' } });
  const others = plans.filter((p) => p.id !== day?.id);
  const startsAt = day?.startsAt ?? startOf(bill.tier ?? '', others, now);
  const length = (bill.item as unknown as PlanTerms).days * DAY;
  const endsAt = new Date(startsAt.getTime() + length);
  if (day) await db.subscription.update({ where: { id: day.id }, data: { state: 'FIXED', endsAt } });
  else await db.subscription.create({ data: { ...planOf(bill), state: 'FIXED', startsAt, endsAt } });
  const later = (at: Date) => new Date(at.getTime() + length);
  for (const small of others) {
    if (rankOf(small.tier) >= rankOf(bill.tier ?? '') || small.endsAt <= startsAt) continue;
    await db.subscription.update({ where: { id: small.id }, data: { endsAt: later(small.endsAt), ...(small.startsAt >= startsAt && { startsAt: later(small.startsAt) }) } });
  }
  if (startsAt <= now) await openAccount(db, bill.userId);
}

/** The plan of this payment is off again, and without another one the account is what it was before: in its demo, or after it. */
async function planOff(db: Db, { id }: Bill, now: Date): Promise<void> {
  await db.subscription.updateMany({ where: { paymentId: id, state: 'PROVISIONAL' }, data: { state: 'OFF' } });
  const { userId, wasDemo } = await db.payment.findUniqueOrThrow({ where: { id }, select: { userId: true, wasDemo: true } });
  if (!wasDemo || (await db.subscription.count({ where: { userId, state: { not: 'OFF' }, endsAt: { gt: now } } })) > 0) return;
  // His free days still run, or they are over: never a demo without an end.
  const { demoEndsAt } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { demoEndsAt: true } });
  const before = demoEndsAt && demoEndsAt > now ? 'DEMO' : 'DEMO_EXPIRED';
  await db.user.updateMany({ where: { id: userId, status: 'ACTIVE' }, data: { status: before } });
  await db.user.updateMany({ where: { id: userId, statusBeforeHold: 'ACTIVE' }, data: { statusBeforeHold: before } });
}

const planOf = (bill: Bill) => ({ userId: bill.userId, role: bill.role, tier: bill.tier!, terms: bill.item as Prisma.InputJsonObject, paymentId: bill.id });

/** 24 hours before anybody looked at the money (V5-18): the plan, or the place that is paid for (Phase 11.9). */
export async function runForADay(db: Db, bill: Bill, now: Date): Promise<void> {
  if (await trusted(db, bill.userId)) await (bill.kind === 'PLAN' ? planForADay : placeForADay)(db, bill, now);
}
/** The money is there. */
export const runForAll = (db: Db, bill: Bill, now: Date): Promise<void> => (bill.kind === 'PLAN' ? planForAll : placeForAll)(db, bill, now);
/** It is not there, or nobody looked for 24 hours. */
export const switchOff = (db: Db, bill: Bill, now: Date): Promise<void> => (bill.kind === 'PLAN' ? planOff : placeOff)(db, bill, now);
