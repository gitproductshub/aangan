import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type BrokerCard, brokerCards, OPEN_BROKER, PUBLIC_PROFILE } from '../broker/broker-cards.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';

/** A broker in the Directory. The id is the one of his profile, never of his account. */
export interface SiteBroker extends BrokerCard {
  id: string;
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

  /** 20 at a time, every day in another order, so nobody is always the last one. */
  list(who: DbActor, page: ListQuery): Promise<ListPage<SiteBroker>> {
    const from = Prisma.sql`FROM broker_profiles p JOIN users u ON u.id = p.user_id WHERE ${PUBLIC_PROFILE} AND ${OPEN_BROKER} AND p.is_test = ${isTest(who)}`;
    const place = (id: Prisma.Sql) => Prisma.sql`md5(${id}::text || current_date::text)`;
    return this.database.run(SYSTEM, async (db) => {
      const found = await readListPage(
        null,
        page,
        'asc',
        ({ where: { id }, orderBy, take, skip }) => {
          const last = id && ('gt' in id ? id.gt : id.lt);
          const after = last ? Prisma.sql`AND ${place(Prisma.sql`p.id`)} ${orderBy.id === 'asc' ? Prisma.sql`>` : Prisma.sql`<`} ${place(Prisma.sql`${last}`)}` : Prisma.empty;
          return db.$queryRaw<{ id: string; user_id: string }[]>`SELECT p.id, p.user_id ${from} ${after} ORDER BY ${place(Prisma.sql`p.id`)} ${orderBy.id === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`} LIMIT ${take} OFFSET ${skip}`;
        },
        async () => Number((await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n ${from}`)[0]?.n ?? 0),
      );
      const cards = await brokerCards(db, this.config.hashSecret, found.items.map((r) => r.user_id));
      return {
        ...found,
        items: found.items.flatMap((r) => {
          const card = cards.get(r.user_id);
          return card ? [{ id: r.id, ...card }] : [];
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
