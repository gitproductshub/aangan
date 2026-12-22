import type { AccountStatus } from '../generated/prisma/client.js';

const DAY_MS = 24 * 60 * 60_000;

/** The running demo of a member (V5-22, Common p3 "Demo: X din baaki"). */
export interface DemoInfo {
  /** Whole days left, counted up (the last, partly used day still counts as 1). Never below 1 while the demo runs. */
  daysLeft: number;
  /** Length of the whole demo in days (start = account creation, or the day Super Admin gave it), at least daysLeft. */
  totalDays: number;
}

export interface AccountView {
  /** The state the screens use: a demo whose end has passed is DEMO_EXPIRED even before any job wrote it down. */
  status: AccountStatus;
  demo: DemoInfo | null;
}

/**
 * Which state screen a member sees (V5-22): a DEMO account whose `demoEndsAt` has passed is treated as DEMO_EXPIRED
 * at once (login allowed, straight to the plan screen; data kept). Other states are shown as stored.
 */
export function accountView(
  status: AccountStatus,
  demoEndsAt: Date | null,
  startedAt: Date,
  now: Date = new Date(),
): AccountView {
  if (status !== 'DEMO' || !demoEndsAt) return { status, demo: null };
  if (demoEndsAt.getTime() <= now.getTime()) return { status: 'DEMO_EXPIRED', demo: null };
  const daysLeft = Math.max(1, Math.ceil((demoEndsAt.getTime() - now.getTime()) / DAY_MS));
  const totalDays = Math.max(daysLeft, Math.round((demoEndsAt.getTime() - startedAt.getTime()) / DAY_MS));
  return { status: 'DEMO', demo: { daysLeft, totalDays } };
}
