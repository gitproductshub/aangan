import { Injectable } from '@nestjs/common';
import { LISTING_PURPOSES, type ListingPurpose } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { type EnquiryLine, EnquiriesService } from '../enquiries/enquiries.service.js';
import { RequirementsService } from '../help/requirements.service.js';
import { pageWhere, stateSql } from '../listings/listing-life.js';
import { mayAdd } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import type { OpenLine } from '../listings/open-view.js';
import { marketOf, PropertiesService } from '../listings/properties.service.js';
import { PropertySearch } from '../search/property-search.js';

type Both<T> = Record<ListingPurpose, T>;
/** The dashboard of a customer: only numbers of features that are built, all of them real. Both purposes at once, so the switch on top is instant. */
export interface CustomerBoard {
  /** The member's city, when Aangan works in it; the two below look there, else everywhere. */
  city: Names | null;
  /** Properties of others that came up in the last 7 days. */
  fresh: Both<number>;
  newest: Both<OpenLine[]>;
  saved: number;
  /** "My requirements" that are open, and properties that fit. */
  needs: { open: number; fits: number };
  /** The member's own properties. */
  mine: Both<{ live: number; waiting: number }>;
  /** Enquiries: what waits for an answer, how many he asked himself, the next visits, who asked last. */
  waiting: { in: number; out: number };
  asked: number;
  visits: EnquiryLine[];
  latest: EnquiryLine[];
}

const FRESH_MS = 7 * 24 * 3_600_000;
const NEWEST = 4;
const LINES = 3;

/** Home of a customer (owner rule 22 Dec: the dashboard is the last phase of a Part; Phase 3.10). */
@Injectable()
export class CustomerHomeService {
  constructor(
    private readonly database: DatabaseService,
    private readonly search: PropertySearch,
    private readonly properties: PropertiesService,
    private readonly enquiries: EnquiriesService,
    private readonly requirements: RequirementsService,
  ) {}

  async board(member: AuthMember): Promise<CustomerBoard> {
    mayAdd(member);
    const now = new Date();
    return this.database.run(marketOf(member), async (db) => {
      const { city } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true } });
      const own = city ? await db.listEntry.findFirst({ where: { kind: 'CITY', hiddenAt: null, nameEn: { equals: city, mode: 'insensitive' } }, select: { id: true, nameEn: true, nameHi: true, nameGu: true } }) : null;
      const there = (purpose: ListingPurpose) => ({ purpose, cityId: own?.id, othersThan: member.userId });
      const fresh = await this.search.count(db, LISTING_PURPOSES.map((p) => ({ id: p, filter: { ...there(p), since: new Date(now.getTime() - FRESH_MS) } })), now);
      const [sell, rent] = [await this.search.first(db, there('SELL'), NEWEST, now), await this.search.first(db, there('RENT'), NEWEST, now)];
      const lines = await this.properties.lines(db, member, [...sell, ...rent]);
      return {
        city: own && names(own),
        fresh: { SELL: fresh.get('SELL') ?? 0, RENT: fresh.get('RENT') ?? 0 },
        newest: { SELL: lines.filter((l) => sell.includes(l.id)), RENT: lines.filter((l) => rent.includes(l.id)) },
        saved: await db.savedListing.count({ where: { userId: member.userId, listing: pageWhere(now) } }),
        needs: await this.requirements.forHome(db, member, now),
        mine: await mine(db, member.userId, now),
        ...(await this.enquiries.forHome(db, member, LINES, now)),
      };
    });
  }
}

async function mine(db: Db, userId: string, now: Date): Promise<CustomerBoard['mine']> {
  const rows = await db.$queryRaw<{ purpose: string; state: string; n: bigint }[]>`SELECT l.purpose, ${stateSql(now)} AS state, count(*) AS n FROM listings l WHERE l.owner_id = ${userId}::uuid AND l.deleted_at IS NULL GROUP BY 1, 2`;
  const of = (purpose: ListingPurpose, state: string) => Number(rows.find((r) => r.purpose === purpose && r.state === state)?.n ?? 0);
  const both = (purpose: ListingPurpose) => ({ live: of(purpose, 'LIVE'), waiting: of(purpose, 'WAITING') });
  return { SELL: both('SELL'), RENT: both('RENT') };
}
