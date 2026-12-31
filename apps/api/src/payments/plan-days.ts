import { PLAN_TIERS } from '@aangan/validation';

/** Until the money was looked at, a plan runs this long (V5-18). */
export const PROVISIONAL_MS = 24 * 60 * 60_000;

export interface PlanRow {
  tier: string;
  startsAt: Date;
  endsAt: Date;
}
export const rankOf = (tier: string): number => (PLAN_TIERS as readonly string[]).indexOf(tier);

/**
 * When a plan that is bought now begins: at once, when nothing or only a smaller plan runs; else after the last day of what he has already.
 * `rows` = his plans that run or are still to come.
 */
export function startOf(tier: string, rows: PlanRow[], now: Date): Date {
  const last = Math.max(now.getTime(), ...rows.filter((r) => rankOf(r.tier) >= rankOf(tier)).map((r) => r.endsAt.getTime()));
  return new Date(last);
}
