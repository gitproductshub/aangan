import type { PaidPlace, PlanTerms, PlanTier } from '@aangan/validation';
import type { Db } from '../database/database.service.js';
import type { Bill } from './plan-of-bill.js';

/** What every payment says about itself (V5-17: one form, however it was paid). */
export interface PaidLine {
  id: string;
  /** INV-1001 */
  number: string;
  state: string;
  /** UPI, RAZORPAY or CASHFREE. */
  provider: string;
  /** Of a plan; null = a place that was paid for. */
  tier: PlanTier | null;
  /** Of a place (Phase 11.9); null = a plan. */
  what: PaidPlace | null;
  name: PlanTerms['name'];
  /** null = an event: until it is over. */
  days: number | null;
  paise: number;
  at: string;
  /** When the money was found; only of one that is paid. */
  paidAt: string | null;
}
/** The bill itself: only a payment that is there has one (V5-18). */
export interface BillPaper extends PaidLine {
  transactionId: string;
  /** As he was called on the day the bill was written. */
  payer: string;
  firm: string | null;
  role: string;
  /** From when to when what was bought runs; null = it is no longer there. */
  from: string | null;
  to: string | null;
}

export function paidLine(row: Bill): PaidLine {
  const { name, days, what = null } = row.item as unknown as PlanTerms & { what?: PaidPlace };
  return {
    id: row.id,
    number: row.number,
    state: row.state,
    provider: row.provider,
    tier: row.tier as PlanTier | null,
    what,
    name,
    days,
    paise: row.amountPaise,
    at: row.createdAt.toISOString(),
    paidAt: row.state === 'PAID' ? (row.decidedAt?.toISOString() ?? null) : null,
  };
}
export async function billPaper(db: Db, row: Bill): Promise<BillPaper | null> {
  if (row.state !== 'PAID' || !row.transactionId) return null;
  const plan = row.kind === 'PLAN' ? await db.subscription.findFirst({ where: { paymentId: row.id, state: 'FIXED' }, select: { startsAt: true, endsAt: true } }) : { startsAt: row.runsFrom, endsAt: row.runsUntil };
  return { ...paidLine(row), transactionId: row.transactionId, payer: row.payerName, firm: row.payerFirm, role: row.role, from: plan?.startsAt?.toISOString() ?? null, to: plan?.endsAt?.toISOString() ?? null };
}
