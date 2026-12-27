import { DEAL_KINDS, type DealKind } from '@aangan/validation';
import type { Db } from '../database/database.service.js';

const DAY_MS = 86_400_000;
const INDIA_MS = 5.5 * 3_600_000;

/* Days as "2026-12-26", in India: they sort and compare as plain text. */
export const todayDay = (now = new Date()): string => new Date(now.getTime() + INDIA_MS).toISOString().slice(0, 10);
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** The first day of the month, so many months on. */
export function monthOf(day: string, n = 0): string {
  const [year, month] = [Number(day.slice(0, 4)), Number(day.slice(5, 7))];
  return new Date(Date.UTC(year, month - 1 + n, 1)).toISOString().slice(0, 10);
}
/** Of the financial year, April to March: 2026 = 01/04/2026 to 31/03/2027. */
export const financialYear = (day: string): number => Number(monthOf(day, -3).slice(0, 4));

/** What a broker did or got on one day. */
export interface Figures {
  /** Commission that came, in rupees. */
  earned: number;
  enquiries: number;
  visits: number;
  listings: number;
  customers: number;
  /** With other brokers, accepted by both. */
  agreements: number;
  /** Closed deals of each kind, and the commission of them. */
  deals: Record<DealKind, { n: number; fee: number }>;
}
interface Row {
  what: string;
  day: string;
  n: bigint;
  sum: bigint;
}
const none = (): Figures => ({ earned: 0, enquiries: 0, visits: 0, listings: 0, customers: 0, agreements: 0, deals: Object.fromEntries(DEAL_KINDS.map((k) => [k, { n: 0, fee: 0 }])) as Figures['deals'] });

/** The figures of a broker per day, from one question to the database. Every line names him; the database checks it once more (row-level security). */
export async function figuresOf(db: Db, me: string, from: string, to: string): Promise<{ of: (first: string, last: string) => Figures }> {
  const rows = await db.$queryRaw<Row[]>`
    WITH t AS (SELECT (${from}::date)::timestamp AT TIME ZONE 'Asia/Kolkata' AS a, (${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' AS b)
    SELECT what, day::text AS day, count(*) AS n, coalesce(sum(amount), 0)::bigint AS sum FROM (
      SELECT 'earned' AS what, p.paid_on AS day, p.amount FROM broker_deal_payments p JOIN broker_deals d ON d.id = p.deal_id AND d.deleted_at IS NULL
        WHERE p.broker_id = ${me}::uuid AND p.paid_on BETWEEN ${from}::date AND ${to}::date
      UNION ALL SELECT kind, (stage_at AT TIME ZONE 'Asia/Kolkata')::date, fee_total FROM broker_deals, t
        WHERE broker_id = ${me}::uuid AND deleted_at IS NULL AND stage = 'DONE' AND stage_at >= t.a AND stage_at < t.b
      UNION ALL SELECT 'enquiries', (created_at AT TIME ZONE 'Asia/Kolkata')::date, 0 FROM enquiries, t WHERE to_id = ${me}::uuid AND created_at >= t.a AND created_at < t.b
      UNION ALL SELECT 'visits', (visit_at AT TIME ZONE 'Asia/Kolkata')::date, 0 FROM enquiries, t WHERE to_id = ${me}::uuid AND visit_state = 'AGREED' AND visit_at >= t.a AND visit_at < t.b
      UNION ALL SELECT 'visits', (at AT TIME ZONE 'Asia/Kolkata')::date, 0 FROM broker_visits, t WHERE broker_id = ${me}::uuid AND state <> 'OFF' AND at >= t.a AND at < t.b
      UNION ALL SELECT 'listings', (approved_at AT TIME ZONE 'Asia/Kolkata')::date, 0 FROM listings, t WHERE owner_id = ${me}::uuid AND deleted_at IS NULL AND approved_at >= t.a AND approved_at < t.b
      UNION ALL SELECT 'customers', (created_at AT TIME ZONE 'Asia/Kolkata')::date, 0 FROM broker_customers, t WHERE broker_id = ${me}::uuid AND deleted_at IS NULL AND created_at >= t.a AND created_at < t.b
      UNION ALL SELECT 'agreements', (accepted_at AT TIME ZONE 'Asia/Kolkata')::date, 0 FROM agreements, t
        WHERE (from_id = ${me}::uuid OR to_id = ${me}::uuid) AND kind IN ('BROKER_BROKER', 'NETWORK', 'NEED') AND accepted_at >= t.a AND accepted_at < t.b
    ) x GROUP BY 1, 2`;
  return {
    of: (first, last) => {
      const sum = none();
      for (const row of rows) {
        if (row.day < first || row.day > last) continue;
        if (row.what === 'earned') sum.earned += Number(row.sum);
        else if (row.what in sum.deals) {
          const deal = sum.deals[row.what as DealKind];
          deal.n += Number(row.n);
          deal.fee += Number(row.sum);
        } else sum[row.what as 'enquiries'] += Number(row.n);
      }
      return sum;
    },
  };
}
