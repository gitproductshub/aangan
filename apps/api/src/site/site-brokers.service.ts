import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type BrokerCard, brokerCards, OPEN_BROKER, PUBLIC_PROFILE } from '../broker/broker-cards.js';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import { dailyPage, promotedOf } from './daily-list.js';

/** A broker in the Directory. The id is the one of his profile, never of his account. */
export interface SiteBroker extends BrokerCard {
  id: string;
  /** He paid for a place on top (Phase 11.9). */
  featured?: boolean;
}
export interface SiteBrokerPage extends SiteBroker {
  address: string | null;
  /** The picture, big. */
  picture: string | null;
}

const SYSTEM = { kind: 'system', reason: 'public profiles of brokers' } as const;

/** Directory > Brokers of the public website, and the page of one (P2, P4, V3-6; Phase 5.1). Only who can work now and filled in a profile. */
@Injectable()
export class SiteBrokersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  list(who: DbActor, page: ListQuery): Promise<ListPage<SiteBroker>> {
    const from = Prisma.sql`FROM broker_profiles p JOIN users u ON u.id = p.user_id WHERE ${PUBLIC_PROFILE} AND ${OPEN_BROKER} AND p.is_test = ${isTest(who)}`;
    return this.database.run(SYSTEM, async (db) => {
      const top = await promotedOf(db, Prisma.sql`p.id`, from);
      const found = await dailyPage<{ id: string; user_id: string }>(db, page, Prisma.sql`p.id`, Prisma.sql`p.id, p.user_id`, from, top);
      const cards = await brokerCards(db, this.config.hashSecret, found.items.map((r) => r.user_id));
      return {
        ...found,
        items: found.items.flatMap((r) => {
          const card = cards.get(r.user_id);
          return card ? [{ id: r.id, ...card, ...(top.includes(r.id) && { featured: true }) }] : [];
        }),
      };
    });
  }

  one(who: DbActor, id: string): Promise<SiteBrokerPage> {
    return this.database.run(SYSTEM, async (db) => {
      const [row] = await db.$queryRaw<{ user_id: string; address: string | null; photo_id: string | null }[]>`
        SELECT p.user_id, p.address, p.photo_id FROM broker_profiles p JOIN users u ON u.id = p.user_id
        WHERE p.id = ${id}::uuid AND ${PUBLIC_PROFILE} AND ${OPEN_BROKER} AND p.is_test = ${isTest(who)}`;
      const card = row && (await brokerCards(db, this.config.hashSecret, [row.user_id])).get(row.user_id);
      if (!card) throw refuse('BROKER_GONE', HttpStatus.NOT_FOUND);
      return { id, ...card, address: row.address, picture: row.photo_id && fileLink(this.config.hashSecret, row.photo_id, 'big') };
    });
  }
}

/** A test account that is open in this browser sees the test brokers, everybody else the real ones; never both. */
const isTest = (who: DbActor): boolean => who.kind === 'member';
