import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { ownListing } from '../listings/my-listings.service.js';

/** A broker as an owner sees him before anything is agreed: never a number, an email or an id of ours. */
interface BrokerLine {
  /** Stands for this broker in "send"; another one every time, and only we can read it. */
  pick: string;
  name: string;
  city: string | null;
  /** Aangan checked his RERA number. */
  verified: boolean;
  since: string;
}
export interface BrokerPage {
  items: BrokerLine[];
  more: boolean;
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

/** Can work now: the account is open, the demo is not over, and no report "it is fake" about him was right (V4-8). */
const OPEN = Prisma.sql`u.role = 'BROKER' AND (u.status = 'ACTIVE' OR (u.status = 'DEMO' AND (u.demo_ends_at IS NULL OR u.demo_ends_at > now())))
  AND NOT EXISTS (SELECT 1 FROM listing_reports r JOIN listings l ON l.id = r.listing_id WHERE l.owner_id = u.id AND r.reason = 'FAKE' AND r.outcome = 'DOWN')`;

/** The brokers for "Sell with a broker" (V3-5, V4-8; Phase 3.9): of the city of the property, in another order at every opening. */
@Injectable()
export class BrokersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async list(member: AuthMember, listingId: string, { q, page = 0, seed = randomInt(1_000_000) }: { q?: string; page?: number; seed?: number }): Promise<BrokerPage> {
    mayAdd(member);
    const city = await this.database.run(actorOf(member), async (db) => (await ownListing(db, member, listingId)).city);
    // By name any broker can be found, also of another city, or one that was not here for a while; only the first ten.
    const names = [city?.nameEn, city?.nameHi, city?.nameGu].flatMap((n) => (n ? [n.trim().toLowerCase()] : []));
    const seen = member.test ? Prisma.empty : Prisma.sql`AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.last_seen_at > now() - make_interval(days => ${SEEN_DAYS}::int))`;
    const which = q ? Prisma.sql`AND u.full_name ILIKE ${`%${q.replace(/[\\%_]/g, '\\$&')}%`}` : Prisma.sql`AND lower(trim(u.city)) = ANY (${names}::text[]) ${seen}`;
    const rows = await this.database.run(
      SYSTEM,
      (db) => db.$queryRaw<{ id: string; name: string; city: string | null; verified: boolean; since: Date }[]>`
        SELECT u.id, u.full_name AS name, u.city, u.created_at AS since, EXISTS (SELECT 1 FROM rera_numbers n WHERE n.user_id = u.id AND n.status = 'VERIFIED') AS verified
        FROM users u WHERE ${OPEN} AND u.is_test = ${member.test !== null} ${which}
        ORDER BY md5(u.id::text || ${String(seed)}::text) LIMIT ${PAGE + 1} OFFSET ${q ? 0 : page * PAGE}`,
    );
    return {
      items: rows.slice(0, PAGE).map((r) => ({ pick: encryptText(this.config.hashSecret, PURPOSE, r.id), name: r.name, city: r.city, verified: r.verified, since: r.since.toISOString() })),
      more: rows.length > PAGE && !q && page + 1 < MOST_PAGES,
      seed,
    };
  }

  /** The broker of this pick, if he can still work now. */
  async open(member: AuthMember, pick: string): Promise<string> {
    const id = decryptText(this.config.hashSecret, PURPOSE, pick);
    const rows = id ? await this.database.run(SYSTEM, (db) => db.$queryRaw<{ id: string }[]>`SELECT u.id FROM users u WHERE u.id = ${id}::uuid AND u.is_test = ${member.test !== null} AND ${OPEN}`) : [];
    if (!rows[0]) throw refuse('BROKER_GONE', HttpStatus.CONFLICT);
    return rows[0].id;
  }
}
