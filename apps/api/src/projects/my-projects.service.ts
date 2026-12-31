import { BadRequestException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { cleanRera, type Pin, PROJECT_FILES, type ProjectFields, projectKinds, type ProjectKind, type ProjectStep, type ProjectType } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { closeProjects } from '../agreements/agreement-close.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { UNDO_MS } from '../listings/gone-files.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { PerDayService, today } from '../listings/per-day.service.js';
import { LiveEvents } from '../live/live-events.js';
import { MyPlanService } from '../plans/my-plan.service.js';
import { refuseWord, WordsService } from '../words/words.service.js';
import { companyOf, projectCompany } from './project-company.js';
import { projectPlaces } from './project-places.js';
import { isWhole, PROJECT_FULL, PROJECT_LINE, PROJECT_STATES, type ProjectFull, projectFull, type ProjectLine, projectLine, type ProjectRow, type ProjectState } from './project-view.js';
import { unitsOf } from './unit-view.js';

/** Projects that are being written at the same time: nobody needs more, and nothing can be flooded. */
const MOST_DRAFTS = 20;
/** As the columns are. */
const columns = ({ pin, rera, ...body }: ProjectBody) => ({ ...body, ...(pin === undefined ? {} : { lat: pin?.lat ?? null, lng: pin?.lng ?? null }), ...(rera === undefined ? {} : { rera: rera && cleanRera(rera) }) });
/** Plots, flats, shops: what fits to this type. Plotting is only plots, so that is not asked. */
const fitting = (type: ProjectType | null, kinds: ProjectKind[]) => {
  const may = projectKinds(type);
  return may.length === 1 ? [...may] : may.filter((k) => kinds.includes(k));
};
export type ProjectBody = Partial<ProjectFields> & { step?: ProjectStep };
export interface MyProjects {
  counts: Record<ProjectState, number>;
  /** The company said its name and year: without them a project cannot be sent. */
  company: boolean;
  /** How long a video may be. */
  videoMinutes: number;
  /** So many photos in one project. */
  photos: number;
}

/** The projects of a builder's company (P2 Project; Phase 6.2) or a developer's (P3; Phase 7.3), from the first question to "sent". The database gives only those of the own company. */
@Injectable()
export class MyProjectsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly perDay: PerDayService,
    private readonly plan: MyPlanService,
    private readonly live: LiveEvents,
    private readonly words: WordsService,
  ) {}

  async list(member: AuthMember, input: ListQuery & { status?: ProjectState }): Promise<ListPage<ProjectLine>> {
    return this.database.run(actorOf(member), async (db) => {
      const own = await companyOf(db);
      const where = { companyId: own?.id ?? member.userId, deletedAt: null, ...(input.status ? { status: input.status } : {}) };
      const page = await readListPage(
        member.role,
        input,
        'desc',
        ({ where: from, ...rest }) => db.project.findMany({ where: { AND: [where, from] }, ...rest, include: PROJECT_LINE }),
        () => db.project.count({ where }),
      );
      const units = await unitsOf(db, page.items.map((row) => row.id));
      return { ...page, items: page.items.map((row) => projectLine(this.config.hashSecret, row, units.get(row.id))) };
    });
  }

  async summary(member: AuthMember): Promise<MyProjects> {
    const { videoMinutes, photos = PROJECT_FILES.PHOTO.most } = await this.plan.limits(member);
    return this.database.run(actorOf(member), async (db) => {
      const own = await companyOf(db);
      const groups = own ? await db.project.groupBy({ by: ['status'], where: { companyId: own.id, deletedAt: null }, _count: true }) : [];
      const counts = Object.fromEntries(PROJECT_STATES.map((s) => [s, groups.find((g) => g.status === s)?._count ?? 0])) as MyProjects['counts'];
      return { counts, company: own !== null && (await this.known(db, own.id)), videoMinutes, photos: photos! };
    });
  }

  async one(member: AuthMember, id: string): Promise<ProjectFull> {
    return this.database.run(actorOf(member), async (db) => projectFull(db, this.config.hashSecret, await this.own(db, id)));
  }

  /** The answers of the first step make the draft; from here on everything is saved by itself. */
  async start(member: AuthMember, body: ProjectBody): Promise<{ id: string }> {
    mayAdd(member);
    const type = body.type ?? null;
    if ((member.role === 'DEVELOPER') !== (type !== null)) throw new BadRequestException();
    return this.database.run(actorOf(member), async (db) => {
      // The first project of a member who has written nothing about the company yet.
      if (!(await companyOf(db))) await db.company.upsert({ where: { ownerId: member.userId }, create: { ownerId: member.userId }, update: {} });
      const company = await projectCompany(db);
      await this.roomForDraft(db, company.id);
      const { city } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true } });
      const own = city ? await db.listEntry.findFirst({ where: { kind: 'CITY', hiddenAt: null, nameEn: { equals: city, mode: 'insensitive' } }, select: { id: true } }) : null;
      return db.project.create({ data: { ...columns(body), kinds: fitting(type, body.kinds ?? []), companyId: company.id, cityId: own?.id ?? null }, select: { id: true } });
    });
  }

  async save(member: AuthMember, id: string, body: ProjectBody): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await projectCompany(db);
      const old = await this.own(db, id);
      if (old.status !== 'DRAFT') throw refuse('PROJECT_SENT', HttpStatus.CONFLICT);
      // What Super Admin hid meanwhile stays where it is, but cannot be chosen again.
      if (body.cityId && body.cityId !== old.cityId) await this.entry(db, body.cityId, 'CITY', null);
      const cityId = body.cityId === undefined ? old.cityId : body.cityId;
      if (body.areaId && body.areaId !== old.areaId) await this.entry(db, body.areaId, 'AREA', cityId);
      const type = body.type ?? (old.type as ProjectType | null);
      if ((member.role === 'DEVELOPER') !== (type !== null)) throw new BadRequestException();
      const kinds = body.kinds || body.type ? { kinds: fitting(type, body.kinds ?? (old.kinds as ProjectKind[])) } : {};
      const moved = cityId !== old.cityId && !body.areaId ? { areaId: null } : {};
      const { count } = await db.project.updateMany({ where: { id, status: 'DRAFT', deletedAt: null }, data: { ...columns(body), ...kinds, ...moved } });
      if (count === 0) throw refuse('PROJECT_SENT', HttpStatus.CONFLICT);
    });
  }

  /** RERA number and pin of a project that was sent or is up: what is still empty is filled in, without a new check. What stands there already is changed with "Edit". */
  async fill(member: AuthMember, id: string, { pin, rera }: { pin?: Pin | null; rera?: string | null }): Promise<void> {
    mayAdd(member);
    if (!pin && !rera) throw new BadRequestException();
    await this.database.run(actorOf(member), async (db) => {
      await projectCompany(db);
      const old = await this.own(db, id);
      if (old.status === 'DRAFT') throw refuse('PROJECT_CHANGED', HttpStatus.CONFLICT);
      const { count } = await db.project.updateMany({ where: { id, status: old.status, deletedAt: null, ...(pin ? { lat: null } : {}), ...(rera ? { rera: null } : {}) }, data: columns({ ...(pin && { pin }), ...(rera && { rera }) }) });
      if (count === 0) throw refuse('PROJECT_CHANGED', HttpStatus.CONFLICT);
      await this.log(db, member, 'project.fill', id);
    });
  }

  /** "Send": Aangan checks every project before anybody sees it, also after a change (P1 "Approve / Reject"). */
  async send(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const [aDay, words, { projects: most = null }] = await Promise.all([this.perDay.most('listings'), this.words.current(), this.plan.limits(member)]);
    await this.database.run(actorOf(member), async (db) => {
      const company = await projectCompany(db);
      const row = await this.own(db, id);
      refuseWord(words, [row.name, row.areaText, row.address, row.about]);
      if (!isWhole(row)) throw refuse('PROJECT_NOT_COMPLETE', HttpStatus.CONFLICT);
      if (row.status !== 'DRAFT') throw refuse('PROJECT_SENT', HttpStatus.CONFLICT);
      if (!(await this.known(db, company.id))) throw refuse('COMPANY_FIRST', HttpStatus.CONFLICT);
      // Held until the end: two sent at once count one after the other.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`projects:${company.id}`}, 0))`;
      if ((await db.project.count({ where: { companyId: company.id, sentAt: { gte: today(new Date()) } } })) >= aDay) throw refuse('LISTING_DAY_FULL', HttpStatus.CONFLICT);
      await this.placeFor(db, company.id, most);
      const { count } = await db.project.updateMany({
        where: { id, status: 'DRAFT', deletedAt: null },
        data: { status: 'WAITING', sentAt: new Date(), rejectReason: null, ...(row.areaId ? { areaText: null } : {}), ...(row.stage === 'READY' ? { readyBy: null } : {}) },
      });
      if (count === 0) throw refuse('PROJECT_SENT', HttpStatus.CONFLICT);
      await this.log(db, member, 'project.send', id);
    });
  }

  /** Is one of the places of the plan free? One at a time per company, so two taps never take the last one twice. */
  private async placeFor(db: Db, companyId: string, most: number | null): Promise<void> {
    if (most === null) return;
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`projects:${companyId}`}, 0))`;
    if ((await db.project.count({ where: { companyId, ...projectPlaces } })) >= most) throw refuse('PROJECT_PLACES_FULL', HttpStatus.CONFLICT);
  }

  /** "Edit" of one that was sent, is up or was refused: a draft again; nobody sees it until Aangan checked it once more. */
  async reopen(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await projectCompany(db);
      await this.own(db, id);
      const { count } = await db.project.updateMany({ where: { id, status: { not: 'DRAFT' }, deletedAt: null }, data: { status: 'DRAFT', step: 'base', sentAt: null, approvedAt: null } });
      if (count > 0) await this.log(db, member, 'project.reopen', id);
    });
  }

  /** Out of every list; the row stays, the files of a draft leave the storage when "Undo" is over (GoneFilesService). */
  async remove(member: AuthMember, id: string): Promise<{ undo: boolean }> {
    const done = await this.database.run(actorOf(member), async (db) => {
      await projectCompany(db);
      await this.own(db, id);
      const { count } = await db.project.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date(), undoUntil: new Date(Date.now() + UNDO_MS) } });
      if (count === 0) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
      await this.log(db, member, 'project.remove', id);
      return { undo: true };
    });
    // The agreements with brokers are the owner's: also when a manager deletes the project Aangan closes them, and "Undo" does not bring them back.
    const others = await this.database.run({ kind: 'system', reason: 'agreements of a deleted project' }, (db) => closeProjects(db, [id]));
    for (const who of others) this.live.tell(who, 'agreements');
    return done;
  }

  /** "Undo" of `remove`: as it was. */
  async restore(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const { projects: most = null } = await this.plan.limits(member);
    await this.database.run(actorOf(member), async (db) => {
      const company = await projectCompany(db);
      const where = { id, companyId: company.id, deletedAt: { not: null }, undoUntil: { gt: new Date() } };
      const row = await db.project.findFirst({ where, select: { status: true } });
      if (!row) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
      if (row.status === 'DRAFT') await this.roomForDraft(db, company.id);
      else if (row.status !== 'REJECTED') await this.placeFor(db, company.id, most);
      const { count } = await db.project.updateMany({ where, data: { deletedAt: null, undoUntil: null } });
      if (count > 0) await this.log(db, member, 'project.restore', id);
    });
  }

  private log(db: Db, member: AuthMember, action: Extract<AuditAction, `project.${string}`>, id: string): Promise<void> {
    return writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action, entityType: 'project', entityId: id });
  }

  /** Of the own company; anybody else's reads as "not there". */
  private async own(db: Db, id: string): Promise<ProjectRow> {
    const company = await companyOf(db);
    const row = company && (await db.project.findFirst({ where: { id, companyId: company.id, deletedAt: null }, include: PROJECT_FULL }));
    if (!row) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  private async known(db: Db, companyId: string): Promise<boolean> {
    return (await db.company.count({ where: { id: companyId, name: { not: null }, sinceYear: { not: null } } })) > 0;
  }

  private async entry(db: Db, id: string, kind: 'CITY' | 'AREA', parentId: string | null): Promise<void> {
    if ((await db.listEntry.count({ where: { id, kind, parentId, hiddenAt: null } })) === 0) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
  }

  private async roomForDraft(db: Db, companyId: string): Promise<void> {
    if ((await db.project.count({ where: { companyId, status: 'DRAFT', deletedAt: null } })) >= MOST_DRAFTS) throw refuse('LISTING_DRAFTS_FULL', HttpStatus.CONFLICT);
  }
}
