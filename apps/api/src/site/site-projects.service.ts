import { buffer } from 'node:stream/consumers';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PaymentStep } from '@aangan/validation';
import { OPEN_COMPANY } from '../broker/broker-cards.js';
import { type CompanyCard, companyCards, PUBLIC_COMPANY } from '../builder/company-cards.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { fileKey } from '../files/file-links.js';
import { previewPhoto } from '../files/photo.js';
import { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import { PROJECT_FULL, PROJECT_LINE, projectFull, type ProjectFull, type ProjectFileView, projectLine, type ProjectLine } from '../projects/project-view.js';
import { type UnitSummary, unitsOf } from '../projects/unit-view.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';

/** One project on its card, as everybody sees it. */
export type SiteProjectLine = Pick<ProjectLine, 'id' | 'name' | 'type' | 'kinds' | 'stage' | 'readyBy' | 'city' | 'area' | 'cover' | 'from'>;
/** One project on its page (P2; Phase 6.3). How many are free of each kind, never which ones. */
export interface SiteProject extends SiteProjectLine, Pick<ProjectFull, 'address' | 'pin' | 'rera' | 'about' | 'amenities' | 'files'> {
  units: UnitSummary;
  plan: PaymentStep[];
  company: CompanyCard;
  /** So many PDFs, for who is logged in: a number may stand in them. */
  brochures: number;
}

const SYSTEM = { kind: 'system', reason: 'public pages of projects' } as const;
const MOST_PAGES = 5000;
const LINE = ['id', 'name', 'type', 'kinds', 'stage', 'readyBy', 'city', 'area', 'cover', 'from'] as const satisfies (keyof SiteProjectLine)[];
const publicLine = (line: ProjectLine): SiteProjectLine => Object.fromEntries(LINE.map((field) => [field, line[field]])) as unknown as SiteProjectLine;

/** The projects that are up, of companies that everybody may see. */
@Injectable()
export class SiteProjectsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly database: DatabaseService,
  ) {}

  one(who: DbActor, id: string): Promise<SiteProject> {
    return this.database.run(SYSTEM, async (db) => {
      const row = await this.open(db, who, id);
      const full = projectFull(this.config.hashSecret, row, (await unitsOf(db, [id])).get(id));
      const [company] = await companyCards(db, this.config.hashSecret, [row.companyId]);
      if (!company) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
      return {
        ...publicLine(full),
        address: full.address,
        pin: full.pin,
        rera: full.rera,
        about: full.about,
        amenities: full.amenities,
        files: full.files.filter((f) => f.kind !== 'BROCHURE'),
        units: full.units,
        plan: full.plan,
        company,
        brochures: full.files.filter((f) => f.kind === 'BROCHURE').length,
      };
    });
  }

  /** The brochures, for a member who is logged in. */
  brochures(who: DbActor, id: string): Promise<ProjectFileView[]> {
    return this.database.run(SYSTEM, async (db) => projectFull(this.config.hashSecret, await this.open(db, who, id)).files.filter((f) => f.kind === 'BROCHURE'));
  }

  /** Its first photo for WhatsApp and others, when somebody sends the link around. */
  async preview(who: DbActor, id: string): Promise<Buffer> {
    const row = await this.database.run(SYSTEM, (db) => this.open(db, who, id));
    const cover = row.files.find((f) => f.kind === 'PHOTO');
    const file = cover && (await this.storage?.get(fileKey(cover.id, 'big')));
    if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
    return previewPhoto(await buffer(file.body));
  }

  /** For the sitemap. */
  pages(who: DbActor): Promise<{ id: string; at: string }[]> {
    return this.database.run(SYSTEM, async (db) => {
      const rows = await db.$queryRaw<{ id: string; updated_at: Date }[]>`SELECT p.id, p.updated_at ${openProjects(who)} ORDER BY p.id DESC LIMIT ${MOST_PAGES}`;
      return rows.map((r) => ({ id: r.id, at: r.updated_at.toISOString() }));
    });
  }

  private async open(db: Db, who: DbActor, id: string) {
    const [there] = await db.$queryRaw<{ id: string }[]>`SELECT p.id ${openProjects(who)} AND p.id = ${id}::uuid`;
    const row = there && (await db.project.findUnique({ where: { id }, include: PROJECT_FULL }));
    if (!row) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
    return row;
  }
}

/** The open projects of one company, the newest first. The caller has seen that the company itself is open. */
export async function projectsOfCompany(db: Db, secret: string, companyId: string): Promise<SiteProjectLine[]> {
  const rows = await db.project.findMany({ where: { companyId, status: 'LIVE', deletedAt: null }, orderBy: { id: 'desc' }, take: 60, include: PROJECT_LINE });
  const units = await unitsOf(db, rows.map((r) => r.id));
  return rows.map((row) => publicLine(projectLine(secret, row, units.get(row.id))));
}

/** A test account that is open in this browser sees the test projects, everybody else the real ones; never both. */
const openProjects = (who: DbActor) =>
  Prisma.sql`FROM projects p JOIN companies c ON c.id = p.company_id JOIN users u ON u.id = c.owner_id WHERE p.status = 'LIVE' AND p.deleted_at IS NULL AND ${PUBLIC_COMPANY} AND ${OPEN_COMPANY} AND c.is_test = ${who.kind === 'member'}`;
