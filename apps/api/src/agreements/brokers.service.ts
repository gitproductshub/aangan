import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type BrokerCard, brokerCards, OPEN_BROKER } from '../broker/broker-cards.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { promotedOf } from '../site/daily-list.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { ownListing } from '../listings/my-listings.service.js';
import { companyOf } from '../projects/project-company.js';
import { openNeeds, ownCustomer } from './needs-of.js';

/** A broker as an owner sees him before anything is agreed: never a number, an email or an id of ours. */
interface BrokerLine extends BrokerCard {
  /** Stands for this broker in "send"; another one every time, and only we can read it. */
  pick: string;
  /** Aangan checked his RERA number. */
  verified: boolean;
  since: string;
  /** Only for another broker (Phase 5.6): his ID. For him and for a builder: that this property (what this customer looks for, this project) is with him already, or he was asked. */
  code?: number | null;
  asked?: boolean;
  /** One of the two places on top, paid for (V4-8; Phase 11.9). */
  featured?: boolean;
}
export interface BrokerPage {
  items: BrokerLine[];
  more: boolean;
  /** The area of the property, when it is one of the list: the brokers who work there can be asked for alone. */
  area: Names | null;
  /** The order of this opening: the next page goes on with it, the next opening has another one. */
  seed: number;
  /** Of a builder or a developer in his demo (V3-11): so many there are in this city; he is told only a few of them. */
  total?: number;
}
/** V4-8, V5-35: ten, then "Show more". */
const PAGE = 10;
/** What a builder or a developer sees and may do in his demo: a few names, and one or two brokers get something of his (V3-11). */
const DEMO_NAMES = 3;
const DEMO_SHARES = 2;
const inDemo = (member: AuthMember): boolean => (member.role === 'BUILDER' || member.role === 'DEVELOPER') && member.status === 'DEMO';
/** Two at the most were asked ever, project and land together; the one who was asked before can be asked again. One after the other, so two at once never make three. */
export async function demoAllows(db: Db, member: AuthMember, toId: string): Promise<void> {
  if (!inDemo(member)) return;
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`shares:${member.userId}`}, 0))`;
  const others = await db.agreement.groupBy({ by: ['toId'], where: { fromId: member.userId, kind: { in: ['PROJECT', 'OWNER_BROKER'] }, toId: { not: toId } } });
  if (others.length >= DEMO_SHARES) throw refuse('NETWORK_DEMO', HttpStatus.CONFLICT);
}
/** Nobody reads further, and nobody copies the whole list. */
export const MOST_PAGES = 10;
const SEEN_DAYS = 30;
const SYSTEM = { kind: 'system', reason: 'which brokers an owner can choose' } as const;
const PURPOSE = 'broker-pick';

export type BrokersFor = { listingId: string } | { customerId: string } | { projectId: string };
/** Where they are looked for, and who has it already. */
async function around(db: Db, member: AuthMember, about: BrokersFor): Promise<{ inCity: string[]; place: Parameters<typeof names>[0] | null; areaId: string | null; asked: Prisma.Sql }> {
  const plain = (all: (string | null | undefined)[]) => all.flatMap((n) => (n ? [n.trim().toLowerCase()] : []));
  if ('customerId' in about) {
    await ownCustomer(db, member, about.customerId);
    const { city } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true } });
    return { inCity: plain([city]), place: null, areaId: null, asked: Prisma.sql`u.id = ANY (${await openNeeds(db, member, about.customerId, new Date())}::uuid[])` };
  }
  if ('projectId' in about) {
    const company = await companyOf(db);
    const project = company?.role === 'OWNER' ? await db.project.findFirst({ where: { id: about.projectId, companyId: company.id, deletedAt: null }, select: { areaId: true, city: true, area: true } }) : null;
    if (!project) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
    const asked = Prisma.sql`EXISTS (SELECT 1 FROM agreements a WHERE a.project_id = ${about.projectId}::uuid AND a.to_id = u.id
      AND ((a.status IN ('PENDING', 'COUNTER') AND a.answer_by > now()) OR (a.status = 'ACTIVE' AND a.valid_until > now())))`;
    return { inCity: plain([project.city?.nameEn, project.city?.nameHi, project.city?.nameGu]), place: project.area, areaId: project.areaId, asked };
  }
  const { city, area, areaId } = await ownListing(db, member, about.listingId);
  const asked = Prisma.sql`EXISTS (SELECT 1 FROM agreements a WHERE a.listing_id = ${about.listingId}::uuid AND a.to_id = u.id AND a.kind IN ('BROKER_BROKER', 'NETWORK')
    AND ((a.status IN ('PENDING', 'COUNTER') AND a.answer_by > now()) OR (a.status = 'ACTIVE' AND a.valid_until > now())))`;
  return { inCity: plain([city?.nameEn, city?.nameHi, city?.nameGu]), place: area, areaId, asked };
}

/** "482913", "482 913" or "ID 482913": the short ID of a broker. */
const brokerCode = (q: string | undefined): number | null => {
  const digits = q && /^(?:id)?[\s:-]*(\d{3})[\s-]?(\d{3})$/i.exec(q.trim());
  return digits ? Number(`${digits[1]}${digits[2]}`) : null;
};

/** The brokers for "Sell with a broker" (V3-5, V4-8; Phase 3.9): of the city of the property, in another order at every opening. */
@Injectable()
export class BrokersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  /** For a property, for what a customer of his looks for (Phase 5.8), or for a project (Phase 6.6). */
  async list(member: AuthMember, about: BrokersFor, { q, page = 0, seed = randomInt(1_000_000), area }: { q?: string; page?: number; seed?: number; area?: '1' }): Promise<BrokerPage> {
    mayAdd(member);
    // In the demo of a company: always the same few of the city, whatever he asks for.
    const demo = inDemo(member);
    if (demo) [q, page, area] = [undefined, 0, undefined];
    const { inCity, place, areaId, asked } = await this.database.run(actorOf(member), (db) => around(db, member, about));
    // By name any broker can be found, also of another city, or one that was not here for a while; only the first ten.
    const seen = member.test ? Prisma.empty : Prisma.sql`AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.last_seen_at > now() - make_interval(days => ${SEEN_DAYS}::int))`;
    const there = area && areaId ? Prisma.sql`AND EXISTS (SELECT 1 FROM broker_profiles p JOIN broker_areas a ON a.profile_id = p.id WHERE p.user_id = u.id AND a.area_id = ${areaId}::uuid)` : Prisma.empty;
    const broker = member.role === 'BROKER';
    const code = broker ? brokerCode(q) : null;
    const which = code ? Prisma.sql`AND b.code = ${code}::int` : q ? Prisma.sql`AND u.full_name ILIKE ${`%${q.replace(/[\\%_]/g, '\\$&')}%`}` : Prisma.sql`AND lower(trim(u.city)) = ANY (${inCity}::text[]) ${there} ${seen}`;
    return this.database.run(SYSTEM, async (db) => {
      const from = Prisma.sql`FROM users u LEFT JOIN broker_profiles b ON b.user_id = u.id WHERE u.id <> ${member.userId}::uuid AND ${OPEN_BROKER} AND u.is_test = ${member.test !== null} ${which}`;
      // Two that paid stand first; not in a demo, and not when somebody is looked for by name.
      const top = demo || q ? [] : await promotedOf(db, Prisma.sql`u.id`, from, Prisma.sql`${String(seed)}::text`);
      const rows = await db.$queryRaw<{ id: string; verified: boolean; since: Date; code: number | null; asked: boolean }[]>`
        SELECT u.id, u.created_at AS since, b.code, ${asked} AS asked, EXISTS (SELECT 1 FROM rera_numbers n WHERE n.user_id = u.id AND n.status = 'VERIFIED') AS verified
        ${from} ORDER BY (u.id = ANY (${top}::uuid[])) DESC, md5(u.id::text || ${demo ? member.userId : String(seed)}::text) LIMIT ${demo ? DEMO_NAMES : PAGE + 1} OFFSET ${q ? 0 : page * PAGE}`;
      const cards = await brokerCards(db, this.config.hashSecret, rows.slice(0, PAGE).map((r) => r.id));
      return {
        items: rows.flatMap(({ id, verified, since, code: his, asked }) => {
          const card = cards.get(id);
          return card ? [{ pick: encryptText(this.config.hashSecret, PURPOSE, id), ...card, verified, since: since.toISOString(), ...(broker && { code: his }), ...(member.role !== 'CUSTOMER' && { asked }), ...(top.includes(id) && { featured: true }) }] : [];
        }),
        more: rows.length > PAGE && !q && page + 1 < MOST_PAGES,
        area: demo ? null : place && names(place),
        seed,
        ...(demo && { total: Number((await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n ${from}`)[0]?.n ?? 0) }),
      };
    });
  }

  /** The broker of this pick, if he can still work now. */
  async open(member: AuthMember, pick: string): Promise<string> {
    const id = decryptText(this.config.hashSecret, PURPOSE, pick);
    const rows = id ? await this.database.run(SYSTEM, (db) => db.$queryRaw<{ id: string }[]>`SELECT u.id FROM users u WHERE u.id = ${id}::uuid AND u.is_test = ${member.test !== null} AND ${OPEN_BROKER}`) : [];
    if (!rows[0] || id === member.userId) throw refuse('BROKER_GONE', HttpStatus.CONFLICT);
    return rows[0].id;
  }
}
