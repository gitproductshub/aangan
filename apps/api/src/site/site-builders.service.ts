import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { OPEN_COMPANY } from '../broker/broker-cards.js';
import { type CompanyCard, companyCards, PUBLIC_COMPANY } from '../builder/company-cards.js';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import { dailyPage } from './daily-list.js';
import { projectsOfCompany, type SiteProjectLine } from './site-projects.service.js';

export interface SiteBuilderPage extends CompanyCard {
  about: string | null;
  address: string | null;
  /** The logo, big. */
  picture: string | null;
  banner: string | null;
  /** So many units of its projects that are up are sold (V3-6). */
  sold: number;
  /** Those that are up. */
  list: SiteProjectLine[];
}

const SYSTEM = { kind: 'system', reason: 'public pages of builders' } as const;

/** Directory > Builders of the public website, and the page of one company (P2 Company, Web Profiles; Phase 6.1), developers among them (P3 Company; Phase 7.1). Only who can work now and filled in the page. */
@Injectable()
export class SiteBuildersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  list(who: DbActor, page: ListQuery): Promise<ListPage<CompanyCard>> {
    return this.database.run(SYSTEM, async (db) => {
      const found = await dailyPage<{ id: string }>(db, page, Prisma.sql`c.id`, Prisma.sql`c.id`, open(who));
      return { ...found, items: await companyCards(db, this.config.hashSecret, found.items.map((r) => r.id)) };
    });
  }

  one(who: DbActor, id: string): Promise<SiteBuilderPage> {
    return this.database.run(SYSTEM, async (db) => {
      const [row] = await db.$queryRaw<{ about: string | null; address: string | null; logo_id: string | null; banner_id: string | null; sold: number }[]>`
        SELECT c.about, c.address, c.logo_id, c.banner_id,
          (SELECT count(*)::int FROM project_units u JOIN projects p ON p.id = u.project_id WHERE p.company_id = c.id AND p.status = 'LIVE' AND p.deleted_at IS NULL AND u.status = 'SOLD' AND u.deleted_at IS NULL) AS sold
        ${open(who)} AND c.id = ${id}::uuid`;
      const [card] = row ? await companyCards(db, this.config.hashSecret, [id]) : [];
      if (!row || !card) throw refuse('BUILDER_GONE', HttpStatus.NOT_FOUND);
      const link = (file: string | null) => file && fileLink(this.config.hashSecret, file, 'big');
      return { ...card, about: row.about, address: row.address, picture: link(row.logo_id), banner: link(row.banner_id), sold: row.sold, list: await projectsOfCompany(db, this.config.hashSecret, id) };
    });
  }
}

/** A test account that is open in this browser sees the test companies, everybody else the real ones; never both. */
const open = (who: DbActor) => Prisma.sql`FROM companies c JOIN users u ON u.id = c.owner_id WHERE ${PUBLIC_COMPANY} AND ${OPEN_COMPANY} AND c.is_test = ${who.kind === 'member'}`;
