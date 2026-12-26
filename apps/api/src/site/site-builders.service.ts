import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { OPEN_BUILDER } from '../broker/broker-cards.js';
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
  /** Those that are up. */
  list: SiteProjectLine[];
}

const SYSTEM = { kind: 'system', reason: 'public pages of builders' } as const;

/** Directory > Builders of the public website, and the page of one company (P2 Company, Web Profiles; Phase 6.1). Only who can work now and filled in the page. */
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
      const [row] = await db.$queryRaw<{ about: string | null; address: string | null; logo_id: string | null; banner_id: string | null }[]>`SELECT c.about, c.address, c.logo_id, c.banner_id ${open(who)} AND c.id = ${id}::uuid`;
      const [card] = row ? await companyCards(db, this.config.hashSecret, [id]) : [];
      if (!row || !card) throw refuse('BUILDER_GONE', HttpStatus.NOT_FOUND);
      const link = (file: string | null) => file && fileLink(this.config.hashSecret, file, 'big');
      return { ...card, about: row.about, address: row.address, picture: link(row.logo_id), banner: link(row.banner_id), list: await projectsOfCompany(db, this.config.hashSecret, id) };
    });
  }
}

/** A test account that is open in this browser sees the test companies, everybody else the real ones; never both. */
const open = (who: DbActor) => Prisma.sql`FROM companies c JOIN users u ON u.id = c.owner_id WHERE ${PUBLIC_COMPANY} AND ${OPEN_BUILDER} AND c.is_test = ${who.kind === 'member'}`;
