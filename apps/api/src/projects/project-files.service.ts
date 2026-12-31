import { BadRequestException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { PROJECT_FILES, type ProjectFileKind } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { FileKeeper, type Sent } from '../listings/file-keeper.service.js';
import { GoneFilesService, undoSince } from '../listings/gone-files.service.js';
import { STILL_THERE } from '../listings/listing-files.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { projectCompany } from './project-company.js';
import { MyPlanService } from '../plans/my-plan.service.js';
import { projectFile, type ProjectFileView } from './project-view.js';

/** Files one company may add in 24 hours (V5-24 abuse limits). */
const MOST_A_DAY = 150;

/** Photos, floor plans, master plan, 3D design, video and brochure of a project, while it is a draft (P2 Project; Phase 6.2). Checked and stored like those of a property. */
@Injectable()
export class ProjectFilesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly keeper: FileKeeper,
    private readonly gone: GoneFilesService,
    private readonly plan: MyPlanService,
  ) {}

  async add(member: AuthMember, projectId: string, { kind, name }: { kind: ProjectFileKind; name?: string }, body: Sent): Promise<ProjectFileView> {
    mayAdd(member);
    const { as } = PROJECT_FILES[kind];
    this.keeper.fits(as, body);
    const photos = await this.plan.photos(member, 'project');
    await this.database.run(actorOf(member), (db) => this.room(db, projectId, kind, photos));
    const { id, ...about } = await this.keeper.store(as, body);
    try {
      return await this.database.run(actorOf(member), async (db) => {
        // Once more: several files come at the same time.
        const last = await this.room(db, projectId, kind, photos);
        return projectFile(this.config.hashSecret, await db.projectFile.create({ data: { id, projectId, kind, position: last + 1, name: as === 'PDF' ? name || null : null, ...about } }));
      });
    } catch (error) {
      await this.gone.takeAway(id, kind);
      throw error;
    }
  }

  /** The pictures of one kind in this order; those that are not named stay behind them. */
  async order(member: AuthMember, projectId: string, ids: string[]): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await this.draft(db, projectId);
      const first = await db.projectFile.findFirst({ where: { ...STILL_THERE, projectId, id: { in: ids } }, select: { kind: true } });
      if (!first) return;
      const have = (await db.projectFile.findMany({ where: { ...STILL_THERE, projectId, kind: first.kind }, orderBy: { position: 'asc' }, select: { id: true } })).map((p) => p.id);
      const next = [...ids.filter((id) => have.includes(id)), ...have.filter((id) => !ids.includes(id))];
      await db.$executeRaw`UPDATE project_files f SET position = n.at::int FROM unnest(${next}::uuid[]) WITH ORDINALITY AS n(id, at) WHERE f.id = n.id AND f.project_id = ${projectId}::uuid`;
    });
  }

  /** Nobody sees it any more; it leaves the storage when "Undo" is over. */
  async remove(member: AuthMember, projectId: string, id: string): Promise<void> {
    await this.database.run(actorOf(member), async (db) => {
      await this.draft(db, projectId);
      await db.projectFile.updateMany({ where: { ...STILL_THERE, id, projectId }, data: { deletedAt: new Date() } });
    });
  }

  /** "Undo": back in its old place. */
  async restore(member: AuthMember, projectId: string, id: string): Promise<ProjectFileView> {
    mayAdd(member);
    const photos = await this.plan.photos(member, 'project');
    return this.database.run(actorOf(member), async (db) => {
      await this.draft(db, projectId);
      const file = await db.projectFile.findFirst({ where: { id, projectId, inStorage: true, OR: [STILL_THERE, { deletedAt: { gt: undoSince() } }] } });
      if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
      if (file.deletedAt) {
        await this.full(db, projectId, file.kind as ProjectFileKind, photos);
        await db.projectFile.update({ where: { id }, data: { deletedAt: null } });
      }
      return projectFile(this.config.hashSecret, file);
    });
  }

  /** A draft of the own company (a master plan: of a developer); held until the end, so two files at once cannot both take the last place. */
  private async draft(db: Db, projectId: string, kind?: ProjectFileKind): Promise<string> {
    const company = await projectCompany(db);
    const [row] = await db.$queryRaw<{ status: string; type: string | null }[]>`SELECT status, type FROM projects WHERE id = ${projectId}::uuid AND company_id = ${company.id}::uuid AND deleted_at IS NULL FOR UPDATE`;
    if (!row) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
    if (row.status !== 'DRAFT') throw refuse('PROJECT_SENT', HttpStatus.CONFLICT);
    if (kind === 'MASTER' && !row.type) throw new BadRequestException();
    return company.id;
  }

  /** There is room for one more of this kind; gives the last place taken. */
  private async room(db: Db, projectId: string, kind: ProjectFileKind, photos: number): Promise<number> {
    const companyId = await this.draft(db, projectId, kind);
    if ((await db.projectFile.count({ where: { project: { companyId }, createdAt: { gt: new Date(Date.now() - 24 * 60 * 60_000) } } })) >= MOST_A_DAY) throw refuse('FILES_TOO_MANY', HttpStatus.TOO_MANY_REQUESTS);
    return this.full(db, projectId, kind, photos);
  }

  /** `photos`: the number of the plan. */
  private async full(db: Db, projectId: string, kind: ProjectFileKind, photos: number): Promise<number> {
    const { _count, _max } = await db.projectFile.aggregate({ where: { ...STILL_THERE, projectId, kind }, _count: true, _max: { position: true } });
    if (_count >= (kind === 'PHOTO' ? photos : PROJECT_FILES[kind].most)) throw refuse('FILES_FULL', HttpStatus.CONFLICT);
    return _max.position ?? 0;
  }
}
