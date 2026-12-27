import { BadRequestException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { MONEY_FOR, MONEY_WAYS, type MoneyFields, type MoneyFor, type MoneyWay, moneyFits, PROJECT_MONEY, type ProjectKind, type ProjectType, type ProjectWork, projectWorks, type ProjectWorks } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { undoSince } from '../listings/gone-files.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';

export interface MoneyLine extends MoneyFields {
  id: string;
}
/** "Project financial overview" (P3): what it may cost, what was paid and came in, and what the units and plots are worth. */
export interface MoneyOverview {
  project: { id: string; name: string | null };
  plan: number | null;
  out: number;
  in: number;
  /** The biggest first. */
  by: Record<MoneyWay, { what: MoneyFor; amount: number }[]>;
  /** By the prices of the units: sold, booked and still free; `open` = so many have no price. */
  units: Record<'SOLD' | 'BOOKED' | 'AVAILABLE', { n: number; worth: number }> & { open: number };
}

const KEY = 'project-money';
type Details = Omit<MoneyFields, 'way'>;
export const sealedMoney = (secret: string, { what, amount, day, note }: Details): string => encryptText(secret, KEY, JSON.stringify({ what, amount, day, note }));
export const sealedPlan = (secret: string, amount: number): string => encryptText(secret, KEY, JSON.stringify({ amount }));
const opened = <T>(secret: string, row: { detailsEncrypted: string }): T => JSON.parse(decryptText(secret, KEY, row.detailsEncrypted) ?? 'null') as T;
/** An entry with its project; a plan has no day of its own. */
export interface MoneyEntry {
  projectId: string;
  way: MoneyWay | 'PLAN';
  amount: number;
  /** "2026-12-27" */
  day: string;
}
/** The entries of several projects at once, for their sums (Phase 7.9). */
export async function moneyOf(db: Db, secret: string, where: Prisma.ProjectMoneyWhereInput): Promise<MoneyEntry[]> {
  const rows = await db.projectMoney.findMany({ where, select: { projectId: true, way: true, detailsEncrypted: true } });
  return rows.map((row) => {
    const { amount, day } = opened<{ amount: number; day?: string }>(secret, row);
    return { projectId: row.projectId, way: row.way as MoneyEntry['way'], amount, day: day ?? '' };
  });
}
/** India's day of today, as the calendar on the wall says. */
const today = () => new Date(new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10));

/** How far a project of a developer is, which everybody sees, and its money, which nobody but him sees (P3 Project; Phase 7.5). Super Admin may look at both. */
@Injectable()
export class ProjectWorkService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  /** Goes up at once: only a number and ticks, nothing that Aangan would have to read first. Again on the same day = corrected. */
  async progress(member: AuthMember, projectId: string, percent: number, said: ProjectWorks): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const { type, kinds } = await this.project(db, member, projectId);
      const can = projectWorks(type as ProjectType | null, kinds as ProjectKind[]);
      if (!Object.keys(said).every((work) => can.includes(work as ProjectWork))) throw new BadRequestException();
      const [day, works] = [today(), said as Prisma.InputJsonObject];
      await db.projectProgress.upsert({ where: { projectId_day: { projectId, day } }, create: { projectId, day, percent, works }, update: { percent, works } });
    });
  }

  overview(member: AuthMember, projectId: string): Promise<MoneyOverview> {
    return this.database.run(actorOf(member), async (db) => {
      const { id, name } = await this.project(db, member, projectId);
      const rows = await db.projectMoney.findMany({ where: { projectId, deletedAt: null }, select: { way: true, detailsEncrypted: true }, take: PROJECT_MONEY.entries + 1 });
      const groups = await db.projectUnit.groupBy({ by: ['status'], where: { projectId, deletedAt: null }, _count: { id: true, price: true }, _sum: { price: true } });
      const plan = rows.find((r) => r.way === 'PLAN');
      const sums = Object.fromEntries(
        MONEY_WAYS.map((way) => {
          const of = new Map<MoneyFor, number>();
          for (const row of rows) {
            if (row.way !== way) continue;
            const { what, amount } = opened<Details>(this.config.hashSecret, row);
            of.set(what, (of.get(what) ?? 0) + amount);
          }
          return [way, MONEY_FOR[way].flatMap((what) => (of.has(what) ? [{ what, amount: of.get(what) ?? 0 }] : [])).sort((a, b) => b.amount - a.amount)];
        }),
      ) as MoneyOverview['by'];
      const total = (way: MoneyWay) => sums[way].reduce((n, s) => n + s.amount, 0);
      const worth = (status: string) => {
        const group = groups.find((g) => g.status === status);
        return { n: group?._count.id ?? 0, worth: Number(group?._sum.price ?? 0) };
      };
      return {
        project: { id, name },
        plan: plan ? opened<{ amount: number }>(this.config.hashSecret, plan).amount : null,
        out: total('OUT'),
        in: total('IN'),
        by: sums,
        units: { SOLD: worth('SOLD'), BOOKED: worth('BOOKED'), AVAILABLE: worth('AVAILABLE'), open: groups.reduce((n, g) => n + g._count.id - g._count.price, 0) },
      };
    });
  }

  list(member: AuthMember, projectId: string, way: MoneyWay | undefined, page: ListQuery): Promise<ListPage<MoneyLine>> {
    return this.database.run(actorOf(member), async (db) => {
      await this.project(db, member, projectId);
      const where: Prisma.ProjectMoneyWhereInput = { projectId, way: way ?? { not: 'PLAN' }, deletedAt: null };
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.projectMoney.findMany({ where: { AND: [where, from] }, ...rest }), () => db.projectMoney.count({ where }));
      return { ...found, items: found.items.map((row) => ({ id: row.id, way: row.way as MoneyWay, ...opened<Details>(this.config.hashSecret, row) })) };
    });
  }

  async add(member: AuthMember, projectId: string, entry: MoneyFields): Promise<void> {
    this.checked(member, entry);
    await this.database.run(actorOf(member), async (db) => {
      await this.project(db, member, projectId);
      // Held until the end: two at once are counted one after the other.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`money:${projectId}`}, 0))`;
      if ((await db.projectMoney.count({ where: { projectId, way: { not: 'PLAN' }, deletedAt: null } })) >= PROJECT_MONEY.entries) throw refuse('MONEY_FULL', HttpStatus.CONFLICT);
      await db.projectMoney.create({ data: { projectId, way: entry.way, detailsEncrypted: sealedMoney(this.config.hashSecret, entry) } });
    });
  }

  async change(member: AuthMember, projectId: string, id: string, entry: MoneyFields): Promise<void> {
    this.checked(member, entry);
    await this.changed(member, projectId, id, { deletedAt: null }, { way: entry.way, detailsEncrypted: sealedMoney(this.config.hashSecret, entry) });
  }

  async remove(member: AuthMember, projectId: string, id: string): Promise<void> {
    await this.changed(member, projectId, id, { deletedAt: null }, { deletedAt: new Date() });
  }

  async restore(member: AuthMember, projectId: string, id: string): Promise<void> {
    await this.changed(member, projectId, id, { deletedAt: { gte: undoSince() } }, { deletedAt: null });
  }

  /** What the whole project may cost; null takes it away again. */
  async plan(member: AuthMember, projectId: string, amount: number | null): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await this.project(db, member, projectId);
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`money:${projectId}`}, 0))`;
      const data = amount === null ? { deletedAt: new Date() } : { deletedAt: null, detailsEncrypted: sealedPlan(this.config.hashSecret, amount) };
      const { count } = await db.projectMoney.updateMany({ where: { projectId, way: 'PLAN' }, data });
      if (count === 0 && amount !== null) await db.projectMoney.create({ data: { projectId, way: 'PLAN', detailsEncrypted: sealedPlan(this.config.hashSecret, amount) } });
    });
  }

  private checked(member: AuthMember, entry: MoneyFields): void {
    mayAdd(member);
    if (!moneyFits(entry)) throw new BadRequestException();
  }

  private async changed(member: AuthMember, projectId: string, id: string, where: Prisma.ProjectMoneyWhereInput, data: Prisma.ProjectMoneyUncheckedUpdateManyInput): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await this.project(db, member, projectId);
      const { count } = await db.projectMoney.updateMany({ where: { id, projectId, way: { not: 'PLAN' }, ...where }, data });
      if (count === 0) throw refuse('MONEY_GONE', HttpStatus.NOT_FOUND);
    });
  }

  /** His own project, or any of a developer for Super Admin; everything else reads as "not there". */
  private async project(db: Db, member: AuthMember, id: string): Promise<{ id: string; name: string | null; type: string | null; kinds: string[] }> {
    const row = await db.project.findFirst({
      where: { id, deletedAt: null, type: { not: null }, ...(member.role === 'SUPER_ADMIN' ? {} : { company: { ownerId: member.userId } }) },
      select: { id: true, name: true, type: true, kinds: true },
    });
    if (!row) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
    return row;
  }
}
