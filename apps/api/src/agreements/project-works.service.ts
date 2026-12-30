import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { AuthMember } from '../auth/auth.service.js';
import { OPEN_VENDOR } from '../broker/broker-cards.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { type Names, names } from '../listings/listing-view.js';
import { projectLine } from '../projects/project-view.js';
import { PUBLIC_SHOP, type ShopCard, shopCards } from '../vendor/shop-cards.js';
import { kinds } from '../vendor/shop.service.js';
import { settleAgreements } from './agreement-close.js';
import type { Terms } from './agreement-view.js';
import { AgreementRulesService } from './agreement-rules.service.js';
import { fits, makeAgreement, MOST_A_DAY, openOnes, projectIsUp, type Ticks, type WithBroker } from './agreements.service.js';
import { MOST_PAGES } from './brokers.service.js';
import { ownProject, projectGlimpse } from './project-shares.service.js';

/** A vendor before anything is agreed: name, city and what everybody sees of his shop (Phase 8.5); never a number, an email or an id of his account. */
interface VendorLine {
  /** Stands for this vendor in "send"; another one every time, and only we can read it. */
  pick: string;
  name: string;
  city: string | null;
  since: string;
  /** He has work of this project already, or was asked. */
  asked: boolean;
  /** null = he did not fill in his page yet. */
  shop: Pick<ShopCard, 'id' | 'name' | 'photo' | 'categories' | 'verified' | 'rating'> | null;
}
export interface VendorPage {
  items: VendorLine[];
  /** What he can choose from above the list: Super Admin's kinds of work. */
  categories: (Names & { id: string })[];
  more: boolean;
  /** The order of this opening, as with the brokers (V4-8). */
  seed: number;
}
const PAGE = 10;
/** So many vendors of one project stand on its page. */
const MOST_VENDORS = 50;
const OPEN = ['PENDING', 'COUNTER', 'ACTIVE'];
const SYSTEM = { kind: 'system', reason: 'which vendors a builder can choose' } as const;
const PURPOSE = 'vendor-pick';

const shortShop = (s: ShopCard | undefined): VendorLine['shop'] => (s ? { id: s.id, name: s.name, photo: s.photo, categories: s.categories, verified: s.verified, rating: s.rating } : null);

/** "Builder apne project ke liye vendor chun sake" (P6) and "Builder → Vendor, project ka kaam" (V4-2; Phase 6.8): the same agreement as everything else; for a developer too (Phase 8.5). Only the owner of the company signs. */
@Injectable()
export class ProjectWorksService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
    private readonly rules: AgreementRulesService,
  ) {}

  /** The vendors who work on it or were asked, the newest first. */
  async of(member: AuthMember, projectId: string): Promise<{ items: (WithBroker & { asks: boolean })[] }> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      await ownProject(db, projectId);
      const rows = await db.agreement.findMany({ where: { projectId, fromId: member.userId, kind: 'WORK', status: { in: OPEN } }, orderBy: { id: 'desc' }, take: MOST_VENDORS });
      return { items: openOnes(rows, new Date()).map((a) => ({ ...a, asks: rows.some((r) => r.id === a.id && r.turnId === member.userId && a.state !== 'ACTIVE') })) };
    });
  }

  /** Those of the city of the project, in another order at every opening; by name (his own or of the shop) also of another city. */
  async vendors(member: AuthMember, projectId: string, { q, category, page = 0, seed = randomInt(1_000_000) }: { q?: string; category?: string; page?: number; seed?: number }): Promise<VendorPage> {
    mayAdd(member);
    const row = await this.database.run(marketOf(member), (db) => ownProject(db, projectId));
    const cities = [row.city?.nameEn, row.city?.nameHi, row.city?.nameGu].flatMap((n) => (n ? [n.trim().toLowerCase()] : []));
    const like = q && `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const which = like ? Prisma.sql`(u.full_name ILIKE ${like} OR (s.name ILIKE ${like} AND ${PUBLIC_SHOP}))` : Prisma.sql`lower(trim(u.city)) = ANY (${cities}::text[])`;
    const does = category ? Prisma.sql`AND ${PUBLIC_SHOP} AND EXISTS (SELECT 1 FROM vendor_categories c WHERE c.shop_id = s.id AND c.category_id = ${category}::uuid)` : Prisma.empty;
    const { found, shops, categories } = await this.database.run(SYSTEM, async (db) => {
      const found = await db.$queryRaw<{ id: string; name: string; city: string | null; since: Date; asked: boolean; shop: string | null }[]>`
        SELECT u.id, u.full_name AS name, u.city, u.created_at AS since, EXISTS (SELECT 1 FROM agreements a WHERE a.project_id = ${projectId}::uuid AND a.to_id = u.id AND a.kind = 'WORK'
          AND ((a.status IN ('PENDING', 'COUNTER') AND a.answer_by > now()) OR (a.status = 'ACTIVE' AND a.valid_until > now()))) AS asked,
          CASE WHEN ${PUBLIC_SHOP} THEN s.id END AS shop
        FROM users u LEFT JOIN vendor_shops s ON s.user_id = u.id WHERE ${OPEN_VENDOR} AND u.is_test = ${member.test !== null} AND ${which} ${does}
        ORDER BY md5(u.id::text || ${String(seed)}::text) LIMIT ${PAGE + 1} OFFSET ${q ? 0 : page * PAGE}`;
      const shown = found.slice(0, PAGE).flatMap((v) => v.shop ?? []);
      return { found, shops: await shopCards(db, this.config.hashSecret, shown), categories: (await kinds(db)).map((e) => ({ id: e.id, ...names(e) })) };
    });
    return {
      items: found.slice(0, PAGE).map(({ id, since, shop, ...v }) => ({ pick: encryptText(this.config.hashSecret, PURPOSE, id), ...v, since: since.toISOString(), shop: shortShop(shops.find((s) => s.id === shop)) })),
      categories,
      more: found.length > PAGE && !q && page + 1 < MOST_PAGES,
      seed,
    };
  }

  /** The work, the price of all of it and for how long. The vendor reads name and place of the project; its page and both numbers open with the yes of both (V4-4). */
  async send(member: AuthMember, projectId: string, input: { pick: string; terms: Terms; ticks: Ticks }): Promise<{ id: string }> {
    mayAdd(member);
    const rules = await this.rules.forNew('WORK');
    const toId = await this.open(member, input.pick);
    fits('WORK', input.terms, 'SELL');
    const now = new Date();
    const made = await this.database.run(marketOf(member), async (db) => {
      // One after the other: two taps never send the same twice.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`shares:${member.userId}`}, 0))`;
      const row = await ownProject(db, projectId);
      if (row.status !== 'LIVE' || !(await projectIsUp(db, projectId))) throw refuse('PROJECT_GONE', HttpStatus.CONFLICT);
      await settleAgreements(db, { projectId }, now);
      if ((await db.agreement.count({ where: { projectId, toId, status: { in: OPEN } } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      if ((await db.agreement.count({ where: { fromId: member.userId, createdAt: { gte: today(now) } } })) >= MOST_A_DAY) throw refuse('AGREEMENT_DAY_FULL', HttpStatus.CONFLICT);
      return makeAgreement(db, member, { kind: 'WORK', projectId, about: projectGlimpse(projectLine(this.config.hashSecret, row), null, null), toId, terms: input.terms, ticks: input.ticks }, rules, now);
    });
    this.live.tell(toId, 'agreements');
    return made;
  }

  /** The vendor of this pick, if he can still work now. */
  private async open(member: AuthMember, pick: string): Promise<string> {
    const id = decryptText(this.config.hashSecret, PURPOSE, pick);
    const [row] = id ? await this.database.run(SYSTEM, (db) => db.$queryRaw<{ id: string }[]>`SELECT u.id FROM users u WHERE u.id = ${id}::uuid AND u.is_test = ${member.test !== null} AND ${OPEN_VENDOR}`) : [];
    if (!row) throw refuse('VENDOR_GONE', HttpStatus.CONFLICT);
    return row.id;
  }
}
