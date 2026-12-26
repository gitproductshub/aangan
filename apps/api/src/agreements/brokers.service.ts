import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type BrokerCard, brokerCards, OPEN_BROKER } from '../broker/broker-cards.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { ownListing } from '../listings/my-listings.service.js';

/** A broker as an owner sees him before anything is agreed: never a number, an email or an id of ours. */
interface BrokerLine extends BrokerCard {
  /** Stands for this broker in "send"; another one every time, and only we can read it. */
  pick: string;
  /** Aangan checked his RERA number. */
  verified: boolean;
  since: string;
}
export interface BrokerPage {
  items: BrokerLine[];
  more: boolean;
  /** The area of the property, when it is one of the list: the brokers who work there can be asked for alone. */
  area: Names | null;
  /** The order of this opening: the next page goes on with it, the next opening has another one. */
  seed: number;
}
/** V4-8, V5-35: ten, then "Show more". */
const PAGE = 10;
/** Nobody reads further, and nobody copies the whole list. */
export const MOST_PAGES = 10;
const SEEN_DAYS = 30;
const SYSTEM = { kind: 'system', reason: 'which brokers an owner can choose' } as const;
const PURPOSE = 'broker-pick';

/** The brokers for "Sell with a broker" (V3-5, V4-8; Phase 3.9): of the city of the property, in another order at every opening. */
@Injectable()
export class BrokersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(member: AuthMember, listingId: string, { q, page = 0, seed = randomInt(1_000_000), area }: { q?: string; page?: number; seed?: number; area?: '1' }): Promise<BrokerPage> {
    mayAdd(member);
    const { city, area: place, areaId } = await this.database.run(actorOf(member), (db) => ownListing(db, member, listingId));
    // By name any broker can be found, also of another city, or one that was not here for a while; only the first ten.
    const inCity = [city?.nameEn, city?.nameHi, city?.nameGu].flatMap((n) => (n ? [n.trim().toLowerCase()] : []));
    const seen = member.test ? Prisma.empty : Prisma.sql`AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.last_seen_at > now() - make_interval(days => ${SEEN_DAYS}::int))`;
    const there = area && areaId ? Prisma.sql`AND EXISTS (SELECT 1 FROM broker_profiles p JOIN broker_areas a ON a.profile_id = p.id WHERE p.user_id = u.id AND a.area_id = ${areaId}::uuid)` : Prisma.empty;
    const which = q ? Prisma.sql`AND u.full_name ILIKE ${`%${q.replace(/[\\%_]/g, '\\$&')}%`}` : Prisma.sql`AND lower(trim(u.city)) = ANY (${inCity}::text[]) ${there} ${seen}`;
    return this.database.run(SYSTEM, async (db) => {
      const rows = await db.$queryRaw<{ id: string; verified: boolean; since: Date }[]>`
        SELECT u.id, u.created_at AS since, EXISTS (SELECT 1 FROM rera_numbers n WHERE n.user_id = u.id AND n.status = 'VERIFIED') AS verified
        FROM users u WHERE ${OPEN_BROKER} AND u.is_test = ${member.test !== null} ${which}
        ORDER BY md5(u.id::text || ${String(seed)}::text) LIMIT ${PAGE + 1} OFFSET ${q ? 0 : page * PAGE}`;
      const cards = await brokerCards(db, this.config.hashSecret, rows.slice(0, PAGE).map((r) => r.id));
      return {
        items: rows.flatMap(({ id, verified, since }) => {
          const card = cards.get(id);
          return card ? [{ pick: encryptText(this.config.hashSecret, PURPOSE, id), ...card, verified, since: since.toISOString() }] : [];
        }),
        more: rows.length > PAGE && !q && page + 1 < MOST_PAGES,
        area: place && names(place),
        seed,
      };
    });
  }

  /** The broker of this pick, if he can still work now. */
  async open(member: AuthMember, pick: string): Promise<string> {
    const id = decryptText(this.config.hashSecret, PURPOSE, pick);
    const rows = id ? await this.database.run(SYSTEM, (db) => db.$queryRaw<{ id: string }[]>`SELECT u.id FROM users u WHERE u.id = ${id}::uuid AND u.is_test = ${member.test !== null} AND ${OPEN_BROKER}`) : [];
    if (!rows[0]) throw refuse('BROKER_GONE', HttpStatus.CONFLICT);
    return rows[0].id;
  }
}
