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
import { projectLine, type ProjectLine } from '../projects/project-view.js';
import { settleAgreements } from './agreement-close.js';
import type { Terms } from './agreement-view.js';
import { fits, makeAgreement, MOST_A_DAY, openOnes, projectIsUp, type Ticks, type WithBroker } from './agreements.service.js';
import { MOST_PAGES } from './brokers.service.js';
import { ownProject, projectGlimpse } from './project-shares.service.js';

/** A vendor before anything is agreed: only name and city, never a number, an email or an id of ours. What he does and his shop come with his own panel (Part 8). */
interface VendorLine {
  /** Stands for this vendor in "send"; another one every time, and only we can read it. */
  pick: string;
  name: string;
  city: string | null;
  since: string;
  /** He has work of this project already, or was asked. */
  asked: boolean;
}
export interface VendorPage {
  project: ProjectLine;
  items: VendorLine[];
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

/** "Builder apne project ke liye vendor chun sake" (P6) and "Builder → Vendor, project ka kaam" (V4-2; Phase 6.8): the same agreement as everything else. Only the owner of the company signs. */
@Injectable()
export class ProjectWorksService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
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

  /** Those of the city of the project, in another order at every opening; by name also of another city. */
  async vendors(member: AuthMember, projectId: string, { q, page = 0, seed = randomInt(1_000_000) }: { q?: string; page?: number; seed?: number }): Promise<VendorPage> {
    mayAdd(member);
    const row = await this.database.run(marketOf(member), (db) => ownProject(db, projectId));
    const cities = [row.city?.nameEn, row.city?.nameHi, row.city?.nameGu].flatMap((n) => (n ? [n.trim().toLowerCase()] : []));
    const which = q ? Prisma.sql`u.full_name ILIKE ${`%${q.replace(/[\\%_]/g, '\\$&')}%`}` : Prisma.sql`lower(trim(u.city)) = ANY (${cities}::text[])`;
    const found = await this.database.run(
      SYSTEM,
      (db) => db.$queryRaw<{ id: string; name: string; city: string | null; since: Date; asked: boolean }[]>`
        SELECT u.id, u.full_name AS name, u.city, u.created_at AS since, EXISTS (SELECT 1 FROM agreements a WHERE a.project_id = ${projectId}::uuid AND a.to_id = u.id AND a.kind = 'WORK'
          AND ((a.status IN ('PENDING', 'COUNTER') AND a.answer_by > now()) OR (a.status = 'ACTIVE' AND a.valid_until > now()))) AS asked
        FROM users u WHERE ${OPEN_VENDOR} AND u.is_test = ${member.test !== null} AND ${which}
        ORDER BY md5(u.id::text || ${String(seed)}::text) LIMIT ${PAGE + 1} OFFSET ${q ? 0 : page * PAGE}`,
    );
    return {
      project: projectLine(this.config.hashSecret, row),
      items: found.slice(0, PAGE).map(({ id, since, ...v }) => ({ pick: encryptText(this.config.hashSecret, PURPOSE, id), ...v, since: since.toISOString() })),
      more: found.length > PAGE && !q && page + 1 < MOST_PAGES,
      seed,
    };
  }

  /** The work, the price of all of it and for how long. The vendor reads name and place of the project; its page and both numbers open with the yes of both (V4-4). */
  async send(member: AuthMember, projectId: string, input: { pick: string; terms: Terms; ticks: Ticks }): Promise<{ id: string }> {
    mayAdd(member);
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
      return makeAgreement(db, member, { kind: 'WORK', projectId, about: projectGlimpse(projectLine(this.config.hashSecret, row), null, null), toId, terms: input.terms, ticks: input.ticks }, now);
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
