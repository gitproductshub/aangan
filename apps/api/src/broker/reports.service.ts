import { Inject, Injectable } from '@nestjs/common';
import { DEAL_KINDS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { EnquiriesService, type EnquiryLine } from '../enquiries/enquiries.service.js';
import { mayAdd } from '../listings/listing-refusal.js';
import type { OpenLine } from '../listings/open-view.js';
import { marketOf } from '../listings/properties.service.js';
import { addDays, type Figures, figuresOf, monthOf, todayDay } from './figures.js';
import { shownPlaces } from './shown-places.js';

export const PERIODS = ['today', 'week', 'month', 'year'] as const;
export type Period = (typeof PERIODS)[number];

/** One number and the same number of the time before, as far as today: 12 days of this month against the first 12 days of the last. */
type Pair = [now: number, before: number];
export interface BrokerDashboard {
  period: Period;
  /** Of the year that is shown; the first one with anything of his. */
  year: number;
  since: number;
  earned: Pair;
  /** The columns of the chart: a day, or the first day of a month; null = still to come. */
  points: { day: string; amount: number | null }[];
  stats: { enquiries: Pair; visits: Pair; listings: Pair; deals: Pair };
  /** The commission of all closed deals, and what of it came. */
  fees: { total: number; came: number };
  /** Who asked last. */
  recent: EnquiryLine[];
  /** His own Live property that most people ask about. */
  top: { property: OpenLine; enquiries: number; visits: number } | null;
}
export interface BrokerReport {
  /** A financial year, April to March: 2026 = 01/04/2026 to 31/03/2027. */
  year: number;
  since: number;
  /** The months so far, the first one first. */
  months: ({ month: string } & Figures)[];
  /** The properties most people asked about in this year. */
  asked: { property: OpenLine; n: number }[];
}
const MONTHS_SHOWN = 6;
const DAYS_SHOWN = 6;
const MOST_ASKED = 5;
const NEWEST = 3;
const closed = (f: Figures): number => DEAL_KINDS.reduce((n, k) => n + f.deals[k].n, 0);
const yearOf = (day: string): number => Number(day.slice(0, 4));

/** Home and the report of a broker (P4 "Baaki: Reports", dashboard; Phase 5.9): only counted from what he has, nothing is kept twice. */
@Injectable()
export class ReportsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly enquiries: EnquiriesService,
  ) {}

  async dashboard(member: AuthMember, period: Period, asked?: number): Promise<BrokerDashboard> {
    mayAdd(member);
    const now = todayDay();
    return this.database.run(marketOf(member), async (db) => {
      const since = yearOf(await this.firstDay(db, member));
      const year = Math.min(yearOf(now), Math.max(since, asked ?? yearOf(now)));
      const { from, to, before, points } = spanOf(period, now, year);
      const first = [from, before[0], points[0]?.[0] ?? from].sort()[0] as string;
      const figures = await figuresOf(db, member.userId, first, to);
      const [is, was] = [figures.of(from, to), figures.of(...before)];
      const fees = await db.brokerDeal.aggregate({ where: { brokerId: member.userId, deletedAt: null, stage: 'DONE' }, _sum: { feeTotal: true, received: true } });
      return {
        period,
        year,
        since,
        earned: [is.earned, was.earned],
        points: points.map(([a, b]) => ({ day: a, amount: a > now ? null : figures.of(a, b).earned })),
        stats: { enquiries: [is.enquiries, was.enquiries], visits: [is.visits, was.visits], listings: [is.listings, was.listings], deals: [closed(is), closed(was)] },
        fees: { total: Number(fees._sum.feeTotal ?? 0), came: Number(fees._sum.received ?? 0) },
        recent: await this.enquiries.latest(db, member, NEWEST),
        top: await this.top(db, member),
      };
    });
  }

  async report(member: AuthMember, asked?: number): Promise<BrokerReport> {
    mayAdd(member);
    const now = todayDay();
    const of = (day: string) => yearOf(monthOf(day, -3));
    return this.database.run(marketOf(member), async (db) => {
      const since = of(await this.firstDay(db, member));
      const year = Math.min(of(now), Math.max(since, asked ?? of(now)));
      const from = `${year}-04-01`;
      const until = [now, `${year + 1}-03-31`].sort()[0] as string;
      const figures = await figuresOf(db, member.userId, from, until);
      const months = Array.from({ length: 12 }, (_, i) => monthOf(from, i)).filter((m) => m <= until);
      const most = await db.$queryRaw<{ listing_id: string; n: bigint }[]>`
        SELECT listing_id, count(*) AS n FROM enquiries WHERE to_id = ${member.userId}::uuid
          AND created_at >= (${from}::date)::timestamp AT TIME ZONE 'Asia/Kolkata' AND created_at < (${until}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
        GROUP BY 1 ORDER BY 2 DESC, 1 DESC LIMIT ${MOST_ASKED}`;
      const places = await shownPlaces(db, this.config.hashSecret, member, most.map((m) => ({ listingId: m.listing_id })));
      return {
        year,
        since,
        months: months.map((month) => ({ month, ...figures.of(month, addDays(monthOf(month, 1), -1)) })),
        asked: most.flatMap(({ listing_id, n }) => {
          const property = places.get(listing_id);
          return property ? [{ property, n: Number(n) }] : [];
        }),
      };
    });
  }

  /** As far as he can look back: when he came, or the first commission he wrote down for an older time. */
  private async firstDay(db: Db, member: AuthMember): Promise<string> {
    const me = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { createdAt: true } });
    const paid = await db.brokerDealPayment.findFirst({ where: { brokerId: member.userId, deal: { deletedAt: null } }, orderBy: { paidOn: 'asc' }, select: { paidOn: true } });
    return [todayDay(me.createdAt), paid?.paidOn.toISOString().slice(0, 10) ?? '9999'].sort()[0] as string;
  }

  private async top(db: Db, member: AuthMember): Promise<BrokerDashboard['top']> {
    const [most] = await db.$queryRaw<{ id: string; enquiries: bigint; visits: bigint }[]>`
      SELECT l.id, (SELECT count(*) FROM enquiries e WHERE e.listing_id = l.id AND e.to_id = l.owner_id) AS enquiries,
        (SELECT count(*) FROM enquiries e WHERE e.listing_id = l.id AND e.to_id = l.owner_id AND e.visit_state = 'AGREED') + (SELECT count(*) FROM broker_visits v WHERE v.listing_id = l.id AND v.broker_id = l.owner_id AND v.state <> 'OFF') AS visits
      FROM listings l WHERE l.owner_id = ${member.userId}::uuid AND l.status = 'LIVE' AND l.deleted_at IS NULL ORDER BY 2 DESC, 3 DESC, l.approved_at DESC NULLS LAST, l.id DESC LIMIT 1`;
    const property = most && (await shownPlaces(db, this.config.hashSecret, member, [{ listingId: most.id }])).get(most.id);
    return property ? { property, enquiries: Number(most.enquiries), visits: Number(most.visits) } : null;
  }
}

/** The time that is shown, the time before it as far as today, and the columns of the chart, each from its first to its last day. */
export function spanOf(period: Period, now: string, year: number): { from: string; to: string; before: [string, string]; points: [string, string][] } {
  const days = (from: string, n: number): [string, string][] => Array.from({ length: n }, (_, i) => [addDays(from, i), addDays(from, i)]);
  const months = (from: string, n: number): [string, string][] => Array.from({ length: n }, (_, i) => [monthOf(from, i), addDays(monthOf(from, i + 1), -1)]);
  if (period === 'today') return { from: now, to: now, before: [addDays(now, -1), addDays(now, -1)], points: days(addDays(now, 1 - DAYS_SHOWN), DAYS_SHOWN) };
  if (period === 'week') {
    const monday = addDays(now, -((new Date(`${now}T00:00:00Z`).getUTCDay() + 6) % 7));
    return { from: monday, to: now, before: [addDays(monday, -7), addDays(now, -7)], points: days(monday, 7) };
  }
  if (period === 'month') {
    const last = monthOf(now, -1);
    // The 31st against a shorter month: up to its last day.
    return { from: monthOf(now), to: now, before: [last, [`${last.slice(0, 8)}${now.slice(8)}`, addDays(monthOf(now), -1)].sort()[0] as string], points: months(monthOf(now, 1 - MONTHS_SHOWN), MONTHS_SHOWN) };
  }
  const from = `${year}-01-01`;
  const running = year === yearOf(now);
  return { from, to: running ? now : `${year}-12-31`, before: [`${year - 1}-01-01`, running ? `${year - 1}${now.slice(4)}` : `${year - 1}-12-31`], points: months(from, 12) };
}
