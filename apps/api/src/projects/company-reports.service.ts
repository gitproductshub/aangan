import { Injectable } from '@nestjs/common';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { addDays, financialYear, monthOf, todayDay } from '../broker/figures.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { mayAdd } from '../listings/listing-refusal.js';
import { type LeadLine, type LeadNumbers, LeadsService, type VisitLine } from './leads.service.js';
import { companyOf, type InCompany } from './project-company.js';

/** Units sold and what they were sold for; `noPrice` = so many of them have no price written down. */
interface Sold {
  n: number;
  value: number;
  noPrice: number;
}
interface UnitCount {
  free: number;
  booked: number;
  sold: number;
}
export interface CompanyBoard {
  customers: Pick<LeadNumbers, 'waiting' | 'notGiven'>;
  /** Visits of today that nobody called off. */
  visitsToday: number;
  /** Of every Live project. */
  units: UnitCount;
  /** The Live projects with the most units still free. */
  projects: ({ id: string; name: string | null } & UnitCount)[];
  liveProjects: number;
  /** The last six months, this one last; null = Sales does not see it. */
  sold: ({ month: string } & Sold)[] | null;
  latest: LeadLine[];
  /** The next visits, from now on. */
  next: VisitLine[];
}
export interface Counts {
  sold: Sold;
  customers: number;
  visits: number;
}
export interface CompanyReport {
  /** A financial year, April to March: 2026 = 01/04/2026 to 31/03/2027. */
  year: number;
  since: number;
  months: ({ month: string } & Counts)[];
  projects: ({ id: string; name: string | null } & Counts)[];
  /** id null = customers that nobody has yet. */
  people: ({ id: string | null; name: string | null; role: string | null } & Counts)[];
  /** Where the customers came from. */
  from: Record<LeadLine['source'], number>;
}

const MONTHS_SHOWN = 6;
const PROJECTS_SHOWN = 5;
const LINES_SHOWN = 4;
const DAYS_AHEAD = 30;
const nothing = (): Counts => ({ sold: { n: 0, value: 0, noPrice: 0 }, customers: 0, visits: 0 });
/** A day in India as the moment it begins. */
const begins = (day: string): Date => new Date(`${day}T00:00:00+05:30`);

interface Row {
  what: 'sold' | 'customers' | 'visits';
  month: string;
  project_id: string;
  person: string | null;
  source: string | null;
  n: bigint;
  value: string;
  no_price: bigint;
}

/** Counted from the units, customers and visits of the company each time: nothing is kept twice, so a sale that is undone is out of it at once (P2 "Sales report"). */
@Injectable()
export class CompanyReportsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly leads: LeadsService,
  ) {}

  async board(member: AuthMember): Promise<CompanyBoard> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      const company = await companyOf(db);
      const sales = company?.role === 'SALES';
      const now = todayDay();
      const months = Array.from({ length: MONTHS_SHOWN }, (_, i) => monthOf(now, i + 1 - MONTHS_SHOWN));
      if (!company) return { customers: { waiting: 0, notGiven: 0 }, visitsToday: 0, units: { free: 0, booked: 0, sold: 0 }, projects: [], liveProjects: 0, sold: months.map((month) => ({ month, ...nothing().sold })), latest: [], next: [] };
      const rows = await db.$queryRaw<{ id: string; name: string | null; free: number; booked: number; sold: number }[]>`
        SELECT p.id, p.name, count(u.id) FILTER (WHERE u.status = 'AVAILABLE')::int AS free, count(u.id) FILTER (WHERE u.status = 'BOOKED')::int AS booked, count(u.id) FILTER (WHERE u.status = 'SOLD')::int AS sold
        FROM projects p LEFT JOIN project_units u ON u.project_id = p.id AND u.deleted_at IS NULL
        WHERE p.company_id = ${company.id}::uuid AND p.status = 'LIVE' AND p.deleted_at IS NULL GROUP BY p.id ORDER BY free DESC, p.id DESC`;
      const { waiting, notGiven } = await this.leads.numbersOf(db, member, company);
      const today = await db.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM project_visits v JOIN project_leads l ON l.id = v.lead_id
        WHERE l.company_id = ${company.id}::uuid AND (NOT ${sales} OR l.assigned_to = ${member.userId}::uuid) AND v.state <> 'OFF' AND v.at >= ${begins(now)} AND v.at < ${begins(addDays(now, 1))}`;
      const sold = sales ? [] : await this.counted(db, company, months[0] as string, now, true);
      return {
        customers: { waiting, notGiven },
        visitsToday: today[0]?.n ?? 0,
        units: rows.reduce((sum, r) => ({ free: sum.free + r.free, booked: sum.booked + r.booked, sold: sum.sold + r.sold }), { free: 0, booked: 0, sold: 0 }),
        projects: rows.slice(0, PROJECTS_SHOWN),
        liveProjects: rows.length,
        sold: sales ? null : months.map((month) => ({ month, ...sumOf(sold.filter((r) => r.month === month)).sold })),
        latest: await this.leads.latest(db, member, company, LINES_SHOWN),
        next: await this.leads.visitsOf(db, member, company, new Date(), DAYS_AHEAD, LINES_SHOWN),
      };
    });
  }

  /** `before` = the year of something older that the company has, beside its units. */
  async report(member: AuthMember, asked?: number, before?: number): Promise<CompanyReport> {
    mayAdd(member);
    const now = todayDay();
    return this.database.run(actorOf(member), async (db) => {
      const company = await companyOf(db);
      const [first] = company
        ? await db.$queryRaw<{ at: Date }[]>`
          SELECT least(c.created_at, (SELECT min(u.sold_at) FROM project_units u JOIN projects p ON p.id = u.project_id WHERE p.company_id = c.id AND p.deleted_at IS NULL AND u.deleted_at IS NULL AND u.status = 'SOLD')) AS at
          FROM companies c WHERE c.id = ${company.id}::uuid`
        : [];
      const since = Math.min(financialYear(first ? todayDay(first.at) : now), before ?? Infinity);
      const year = Math.min(financialYear(now), Math.max(since, asked ?? financialYear(now)));
      const from = `${year}-04-01`;
      const until = [now, `${year + 1}-03-31`].sort()[0] as string;
      const rows = company ? await this.counted(db, company, from, until) : [];
      const projects = rows.length > 0 ? await db.project.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.project_id))] } }, select: { id: true, name: true } }) : [];
      const names = await db.$queryRaw<{ id: string; name: string; role: string }[]>`SELECT id, name, role FROM app_company_names()`;
      const known = (id: string | null) => (names.some((n) => n.id === id) ? id : null);
      const loose = rows.filter((r) => known(r.person) === null);
      const source = (name: string) => rows.reduce((n, r) => n + (r.what === 'customers' && r.source === name ? Number(r.n) : 0), 0);
      return {
        year,
        since,
        months: Array.from({ length: 12 }, (_, i) => monthOf(from, i))
          .filter((m) => m <= until)
          .map((month) => ({ month, ...sumOf(rows.filter((r) => r.month === month)) })),
        projects: projects.map((p) => ({ ...p, ...sumOf(rows.filter((r) => r.project_id === p.id)) })).sort(best),
        people: [
          ...names.map((n) => ({ ...n, ...sumOf(rows.filter((r) => r.person === n.id)) })).sort(best),
          ...(loose.length > 0 ? [{ id: null, name: null, role: null, ...sumOf(loose) }] : []),
        ],
        from: { ASKED: source('ASKED'), OWN: source('OWN'), BROKER: source('BROKER') },
      };
    });
  }

  /** One question for all of it, per month, project, person and way: a few dozen lines, also for thousands of customers. Days are days in India. */
  private counted(db: Db, company: InCompany, from: string, to: string, onlySold = false): Promise<Row[]> {
    const [a, b] = [begins(from), begins(addDays(to, 1))];
    return db.$queryRaw<Row[]>`
      SELECT what, to_char(date_trunc('month', at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS month, project_id, person, source, count(*) AS n,
        coalesce(sum(price), 0)::text AS value, count(*) FILTER (WHERE what = 'sold' AND price IS NULL) AS no_price
      FROM (
        SELECT 'sold' AS what, u.sold_at AS at, u.project_id, l.assigned_to AS person, NULL AS source, u.price
          FROM project_units u JOIN projects p ON p.id = u.project_id LEFT JOIN project_leads l ON l.id = u.lead_id
          WHERE p.company_id = ${company.id}::uuid AND p.deleted_at IS NULL AND u.deleted_at IS NULL AND u.status = 'SOLD' AND u.sold_at >= ${a} AND u.sold_at < ${b}
        UNION ALL
        SELECT 'customers', l.created_at, l.project_id, l.assigned_to, l.source, NULL
          FROM project_leads l WHERE NOT ${onlySold} AND l.company_id = ${company.id}::uuid AND l.created_at >= ${a} AND l.created_at < ${b}
        UNION ALL
        SELECT 'visits', v.at, l.project_id, l.assigned_to, NULL, NULL
          FROM project_visits v JOIN project_leads l ON l.id = v.lead_id WHERE NOT ${onlySold} AND l.company_id = ${company.id}::uuid AND v.state = 'AGREED' AND v.at >= ${a} AND v.at < ${b}
      ) x GROUP BY 1, 2, 3, 4, 5`;
  }
}

function sumOf(rows: Row[]): Counts {
  const sum = nothing();
  for (const r of rows) {
    if (r.what !== 'sold') sum[r.what] += Number(r.n);
    else {
      sum.sold.n += Number(r.n);
      sum.sold.value += Number(r.value);
      sum.sold.noPrice += Number(r.no_price);
    }
  }
  return sum;
}
/** Most sold first, then most customers. */
const best = (a: Counts, b: Counts): number => b.sold.value - a.sold.value || b.sold.n - a.sold.n || b.customers - a.customers;
