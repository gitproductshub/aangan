import { BadRequestException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type PaymentStep, PROJECT_KINDS, projectKinds, type ProjectType, unitHasBhk, UNIT_STATES, type UnitFields, UNITS, type UnitState } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { UNDO_MS } from '../listings/gone-files.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { LiveEvents } from '../live/live-events.js';
import { leadNames, sellersOf } from './leads.service.js';
import { companyOf, companyPeople, projectCompany } from './project-company.js';
import { type UnitCounts, type UnitLine, unitLine } from './unit-view.js';

type Answers = Omit<UnitFields, 'name'>;
export interface NewUnits extends Answers {
  names: string[];
}

/** The units of a project: which there are, what they cost, which are still free (P2 "Units inventory", "Price"; Phase 6.3). Nothing of it waits for a check. */
@Injectable()
export class UnitsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  async list(member: AuthMember, projectId: string, input: ListQuery & { status?: UnitState; q?: string }): Promise<ListPage<UnitLine>> {
    return this.database.run(actorOf(member), async (db) => {
      await this.project(db, projectId);
      const where: Prisma.ProjectUnitWhereInput = { projectId, deletedAt: null, ...(input.status ? { status: input.status } : {}), ...(input.q ? { name: { contains: input.q, mode: 'insensitive' } } : {}) };
      const page = await readListPage(
        member.role,
        input,
        'asc',
        ({ where: from, ...rest }) => db.projectUnit.findMany({ where: { AND: [where, from] }, ...rest }),
        () => db.projectUnit.count({ where }),
      );
      const names = await leadNames(db, this.config.hashSecret, page.items.flatMap((u) => u.leadId ?? []));
      return { ...page, items: page.items.map((u) => unitLine(u, names)) };
    });
  }

  /** All plots of the project for its map, with everything a tap shows (P3; Phase 7.4). */
  async plots(member: AuthMember, projectId: string): Promise<UnitLine[]> {
    return this.database.run(actorOf(member), async (db) => {
      await this.project(db, projectId);
      const rows = await db.projectUnit.findMany({ where: { projectId, kind: 'PLOT', deletedAt: null }, orderBy: { id: 'asc' }, take: UNITS.project });
      const names = await leadNames(db, this.config.hashSecret, rows.flatMap((u) => u.leadId ?? []));
      return rows.map((u) => unitLine(u, names));
    });
  }

  async counts(member: AuthMember, projectId: string): Promise<UnitCounts> {
    return this.database.run(actorOf(member), async (db) => {
      await this.project(db, projectId);
      const groups = await db.projectUnit.groupBy({ by: ['status'], where: { projectId, deletedAt: null }, _count: true });
      const counts = Object.fromEntries(UNIT_STATES.map((s) => [s, groups.find((g) => g.status === s)?._count ?? 0])) as UnitCounts['counts'];
      return { counts, total: UNIT_STATES.reduce((n, s) => n + counts[s], 0) };
    });
  }

  /** One, or a whole tower at once. A number that is there already stays as it is. */
  async add(member: AuthMember, projectId: string, { names, ...answers }: NewUnits): Promise<{ added: number; there: number }> {
    mayAdd(member);
    return this.write(member, async (db) => {
      const project = await this.project(db, projectId);
      if (!projectKinds(project.type as ProjectType | null).includes(answers.kind)) throw new BadRequestException();
      // Two that add at once count one after the other.
      await db.$queryRaw`SELECT id FROM projects WHERE id = ${projectId}::uuid FOR UPDATE`;
      if ((await db.projectUnit.count({ where: { projectId, deletedAt: null } })) + names.length > UNITS.project) throw refuse('UNITS_FULL', HttpStatus.CONFLICT);
      const { count } = await db.projectUnit.createMany({ data: names.map((name) => ({ projectId, name, ...clean(answers) })), skipDuplicates: true });
      // A kind that the first step did not name: the project has it now, everybody may read it.
      if (count > 0 && !project.kinds.includes(answers.kind) && project.status === 'DRAFT') await db.project.update({ where: { id: projectId }, data: { kinds: PROJECT_KINDS.filter((k) => k === answers.kind || project.kinds.includes(k)) } });
      if (count > 0) await this.log(db, member, 'unit.add', projectId, { count });
      return { added: count, there: names.length - count };
    });
  }

  /** `all`: the same size and price for all other free ones of this kind. A sold one stays as it was sold. */
  async save(member: AuthMember, projectId: string, id: string, { all, name, ...answers }: UnitFields & { all: boolean }): Promise<{ changed: number }> {
    mayAdd(member);
    return this.write(member, async (db) => {
      const old = await this.unit(db, projectId, id);
      if (old.status === 'SOLD') throw refuse('UNIT_CHANGED', HttpStatus.CONFLICT);
      try {
        await db.projectUnit.update({ where: { id }, data: { name, ...clean(answers) } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw refuse('UNIT_NAME_TAKEN', HttpStatus.CONFLICT);
        throw error;
      }
      if (!all) return { changed: 1 };
      const { count } = await db.projectUnit.updateMany({ where: { projectId, id: { not: id }, kind: old.kind, bhk: old.bhk, status: 'AVAILABLE', deletedAt: null }, data: clean(answers) });
      return { changed: count + 1 };
    });
  }

  /** Booked, sold, or free again. It counts only when it still is what the member saw: of two in the same second one is told "changed" (the row is locked, project_units_guard). */
  async status(member: AuthMember, projectId: string, id: string, from: UnitState, to: UnitState): Promise<void> {
    mayAdd(member);
    const sellers = await this.write(member, async (db) => {
      const { name, leadId } = await this.unit(db, projectId, id);
      const now = new Date();
      const { count } = await db.projectUnit.updateMany({
        where: { id, projectId, status: from, deletedAt: null },
        data: { status: to, changedBy: member.userId, ...(to === 'AVAILABLE' ? { bookedAt: null, soldAt: null } : to === 'BOOKED' ? { bookedAt: now, soldAt: null } : { soldAt: now }) },
      });
      if (count === 0) throw refuse('UNIT_CHANGED', HttpStatus.CONFLICT);
      await this.log(db, member, 'unit.status', projectId, { unit: name, from, to });
      return sellersOf(db, leadId ? [leadId] : []);
    });
    // The broker who brought the buyer.
    for (const who of sellers) this.live.tell(who, 'agreements');
  }

  /** Only a free one; "Undo" for some minutes. */
  async remove(member: AuthMember, projectId: string, id: string): Promise<void> {
    await this.write(member, async (db) => {
      const { name } = await this.unit(db, projectId, id);
      const { count } = await db.projectUnit.updateMany({ where: { id, projectId, status: 'AVAILABLE', deletedAt: null }, data: { deletedAt: new Date(), undoUntil: new Date(Date.now() + UNDO_MS) } });
      if (count === 0) throw refuse('UNIT_CHANGED', HttpStatus.CONFLICT);
      await this.log(db, member, 'unit.remove', projectId, { unit: name });
    });
  }

  async restore(member: AuthMember, projectId: string, id: string): Promise<void> {
    mayAdd(member);
    await this.write(member, async (db) => {
      const row = await db.projectUnit.findFirst({ where: { id, projectId, undoUntil: { gt: new Date() }, deletedAt: { not: null } }, select: { name: true } });
      if (!row) throw refuse('UNIT_GONE', HttpStatus.NOT_FOUND);
      if ((await db.projectUnit.count({ where: { projectId, deletedAt: null, name: { equals: row.name, mode: 'insensitive' } } })) > 0) throw refuse('UNIT_NAME_TAKEN', HttpStatus.CONFLICT);
      await db.projectUnit.updateMany({ where: { id }, data: { deletedAt: null, undoUntil: null } });
    });
  }

  /** The payment plan, whole every time; empty = none. Only information: Aangan takes no money for anybody. */
  async plan(member: AuthMember, projectId: string, steps: PaymentStep[]): Promise<void> {
    mayAdd(member);
    await this.write(member, async (db) => {
      await this.project(db, projectId);
      await db.project.update({ where: { id: projectId }, data: { paymentPlan: steps.map(({ what, percent }) => ({ what, percent })) } });
    });
  }

  /** By the owner or a manager of the company; everybody in it sees it at once. */
  private async write<T>(member: AuthMember, work: (db: Db) => Promise<T>): Promise<T> {
    const { done, people } = await this.database.run(actorOf(member), async (db) => {
      const company = await projectCompany(db);
      return { done: await work(db), people: await companyPeople(db, company.id) };
    });
    for (const who of people) if (who !== member.userId) this.live.tell(who, 'projects');
    return done;
  }

  /** Of the own company, also for Sales to look at; anybody else's reads as "not there". */
  private async project(db: Db, id: string) {
    const company = await companyOf(db);
    const row = company && (await db.project.findFirst({ where: { id, companyId: company.id, deletedAt: null }, select: { type: true, kinds: true, status: true } }));
    if (!row) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  private async unit(db: Db, projectId: string, id: string) {
    await this.project(db, projectId);
    const row = await db.projectUnit.findFirst({ where: { id, projectId, deletedAt: null } });
    if (!row) throw refuse('UNIT_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  private log(db: Db, member: AuthMember, action: Extract<AuditAction, `unit.${string}`>, projectId: string, details: Record<string, string | number>): Promise<void> {
    return writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action, entityType: 'project', entityId: projectId, details });
  }
}

/** Rooms only for a home. */
const clean = ({ kind, bhk, area, price }: Answers) => ({ kind, bhk: unitHasBhk(kind) ? bhk : null, area, price });
