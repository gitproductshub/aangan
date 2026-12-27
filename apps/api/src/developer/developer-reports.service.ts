import { Inject, Injectable } from '@nestjs/common';
import type { PartnerKind } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { financialYear, monthOf } from '../broker/figures.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { type CompanyBoard, type CompanyReport, CompanyReportsService, type Counts } from '../projects/company-reports.service.js';
import { type PartnerLine, PartnersService } from './partners.service.js';
import { type MoneyEntry, moneyOf } from './project-work.service.js';

interface Money {
  out: number;
  in: number;
}
export interface DeveloperBoard extends Omit<CompanyBoard, 'projects'> {
  /** `done` = percent of the work, as said last. */
  projects: (CompanyBoard['projects'][number] & { done: number | null })[];
  /** Of all projects together; null = nothing written down yet. */
  money: (Money & { /** What they may cost together; null = one of them has no plan, the two would not belong together. */ plan: number | null }) | null;
  /** The newest investors and owners of land. */
  partners: PartnerLine[];
}
type Year = Counts & Money & Record<PartnerKind, number>;
export interface DeveloperReport extends Pick<CompanyReport, 'year' | 'since'> {
  months: ({ month: string } & Year)[];
  projects: ({ id: string; name: string | null } & Year)[];
}

const LINES_SHOWN = 4;
const sumOf = (entries: MoneyEntry[]): Money => {
  const of = (way: 'OUT' | 'IN') => entries.reduce((n, e) => n + (e.way === way ? e.amount : 0), 0);
  return { out: of('OUT'), in: of('IN') };
};

/** Home and "Reports" of a developer (P3 Investor "Reports"; Phase 7.9): the numbers of a company as in Part 6, and on top his money, investors and owners of land. Only he gets it. */
@Injectable()
export class DeveloperReportsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly company: CompanyReportsService,
    private readonly partners: PartnersService,
  ) {}

  async board(member: AuthMember): Promise<DeveloperBoard> {
    const { projects, ...board } = await this.company.board(member);
    return this.database.run(actorOf(member), async (db) => {
      const ids = projects.map((p) => p.id);
      const said = ids.length ? await db.projectProgress.findMany({ where: { projectId: { in: ids } }, orderBy: [{ projectId: 'asc' }, { day: 'desc' }], distinct: ['projectId'], select: { projectId: true, percent: true } }) : [];
      const money = await this.money(db, member);
      const plans = money.filter((e) => e.way === 'PLAN');
      const plan = plans.length > 0 && money.every((e) => plans.some((p) => p.projectId === e.projectId)) ? plans.reduce((n, e) => n + e.amount, 0) : null;
      const sum = sumOf(money);
      return {
        ...board,
        projects: projects.map((p) => ({ ...p, done: said.find((s) => s.projectId === p.id)?.percent ?? null })),
        money: money.length > 0 ? { ...sum, plan } : null,
        partners: await this.partners.latest(db, member, LINES_SHOWN),
      };
    });
  }

  async report(member: AuthMember, asked?: number): Promise<DeveloperReport> {
    const { money, first } = await this.database.run(actorOf(member), async (db) => {
      const entries = (await this.money(db, member)).filter((e) => e.way !== 'PLAN');
      return { money: entries, first: entries.reduce<string | undefined>((day, e) => (day === undefined || e.day < day ? e.day : day), undefined) };
    });
    // The money may be older than the page of the company: the land was paid long before.
    const { year, since, months, projects } = await this.company.report(member, asked, first === undefined ? undefined : financialYear(first));
    const inYear = money.filter((e) => financialYear(e.day) === year);
    return this.database.run(actorOf(member), async (db) => {
      const asks = await db.$queryRaw<{ month: string; kind: PartnerKind; project_id: string | null; n: number }[]>`
        SELECT to_char(date_trunc('month', a.created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS month, a.kind, a.project_id, count(*)::int AS n
        FROM partner_asks a JOIN companies c ON c.id = a.company_id
        WHERE c.owner_id = ${member.userId}::uuid AND a.created_at >= ${new Date(`${year}-04-01T00:00:00+05:30`)} AND a.created_at < ${new Date(`${year + 1}-04-01T00:00:00+05:30`)}
        GROUP BY 1, 2, 3`;
      const more = (entries: MoneyEntry[], who: typeof asks) => {
        const of = (kind: PartnerKind) => who.reduce((n, a) => n + (a.kind === kind ? a.n : 0), 0);
        return { ...sumOf(entries), INVEST: of('INVEST'), LAND: of('LAND') };
      };
      // A project with money or an investor, without a sale or a buyer, belongs to the year as well.
      const missing = [...new Set([...inYear.map((e) => e.projectId), ...asks.flatMap((a) => a.project_id ?? [])])].filter((id) => !projects.some((p) => p.id === id));
      const quiet = missing.length ? await db.project.findMany({ where: { id: { in: missing }, deletedAt: null }, orderBy: { id: 'desc' }, select: { id: true, name: true } }) : [];
      const nothing: Counts = { sold: { n: 0, value: 0, noPrice: 0 }, customers: 0, visits: 0 };
      return {
        year,
        since,
        months: months.map((m) => ({ ...m, ...more(inYear.filter((e) => monthOf(e.day) === m.month), asks.filter((a) => a.month === m.month)) })),
        projects: [...projects, ...quiet.map((p) => ({ ...p, ...nothing }))].map((p) => ({ ...p, ...more(inYear.filter((e) => e.projectId === p.id), asks.filter((a) => a.project_id === p.id)) })),
      };
    });
  }

  private money(db: Db, member: AuthMember): Promise<MoneyEntry[]> {
    return moneyOf(db, this.config.hashSecret, { deletedAt: null, project: { deletedAt: null, company: { ownerId: member.userId } } });
  }
}
