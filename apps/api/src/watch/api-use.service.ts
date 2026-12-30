import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { indiaDay } from '../common/india-day.js';
import { currentRequest } from '../common/request-context.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { type AccountRole, Prisma } from '../generated/prisma/client.js';
import { alertSuperAdmin } from '../monitoring/alerts.js';
import { clientIp } from '../rate-limit/client-ip.js';
import { GateService } from './gate.service.js';

interface HttpRequest {
  method: string;
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
  baseUrl?: string;
  route?: { path?: string };
}
interface HttpResponse {
  statusCode: number;
  getHeader(name: string): unknown;
  once(event: 'finish', listener: () => void): void;
}

export const USE_DAYS = [1, 7, 30] as const;
interface UseNumbers {
  count: number;
  refused: number;
  bytes: number;
  /** How long an answer took on average. */
  ms: number;
  lastAt: string;
}
type Person = { id: string; fullName: string; role: AccountRole };
/** A member (null = visitors without a login) or a route. */
export type UseRow = UseNumbers & { member?: Person | null; route?: string };
export interface UseOne {
  days: { day: string; count: number }[];
  rows: UseRow[];
}

const FLUSH_MS = 20_000;
const HOUR_MS = 3_600_000;
const SWEEP_MS = 6 * HOUR_MS;
/** The busiest; the rest is noise. */
const BUSIEST = 50;
const MOST_LINES = 15;
const SYSTEM: DbActor = { kind: 'system', reason: 'api use' };
/** Photos and videos are what a page is made of; everything else (lists, papers) counts as data. */
const PICTURE = /^(image|video)\//;

/** API Usage Monitor (P1 Security "kaun, kab, kaunsi API, kitni baar"; Phase 10.4). Counted in memory after each answer and written every 20 seconds, so no request waits for it. */
@Injectable()
export class ApiUseService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('ApiUse');
  private counted = new Map<string, { day: string; userId: string | null; route: string; count: number; refused: number; ms: number; bytes: number; lastAt: Date }>();
  private readonly opened = new Map<string, { until: number; bytes: number; told: number }>();
  private timer: NodeJS.Timeout | undefined;
  private over = false;
  private swept = 0;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly gate: GateService,
  ) {}

  onApplicationBootstrap(): void {
    const again = async () => {
      await this.flush();
      if (Date.now() - this.swept > SWEEP_MS) await this.sweep().catch(() => undefined);
      if (this.over) return;
      this.wait(again);
    };
    this.wait(again);
  }
  private wait(again: () => Promise<void>): void {
    this.timer = setTimeout(() => void again(), FLUSH_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.over = true;
    clearTimeout(this.timer);
    await this.flush();
  }

  /** Express middleware, before everything: counts when the answer is out. */
  readonly count = (req: HttpRequest, res: HttpResponse, next: () => void): void => {
    const started = performance.now();
    const context = currentRequest();
    res.once('finish', () => {
      const path = `${req.baseUrl ?? ''}${req.route?.path ?? ''}`.replace(/^\/api\/v1/, '');
      if (!path || path.startsWith('/health')) return;
      const now = new Date();
      const bytes = Number(res.getHeader('content-length')) || 0;
      const userId = context?.userId ?? null;
      const [day, route] = [indiaDay(now), `${req.method} ${path}`.slice(0, 200)];
      const key = `${day}|${userId}|${route}`;
      const row = this.counted.get(key) ?? { day, userId, route, count: 0, refused: 0, ms: 0, bytes: 0, lastAt: now };
      this.counted.set(key, { ...row, count: row.count + 1, refused: row.refused + (res.statusCode >= 400 ? 1 : 0), ms: row.ms + Math.round(performance.now() - started), bytes: row.bytes + bytes, lastAt: now });
      if (!PICTURE.test(String(res.getHeader('content-type') ?? ''))) this.data(userId, clientIp(req, this.config.trustCloudflareIp), bytes);
    });
    next();
  };

  /** V5-24 "achanak zyada data download": one member (or one connection without a login) opens very much within an hour. */
  private data(userId: string | null, ip: string, bytes: number): void {
    const now = Date.now();
    const key = userId ?? ip;
    if (!key || bytes === 0) return;
    let window = this.opened.get(key);
    if (!window || window.until <= now) {
      if (this.opened.size > 10_000) for (const [old, { until }] of this.opened) if (until <= now) this.opened.delete(old);
      window = { until: now + HOUR_MS, bytes: 0, told: 0 };
      this.opened.set(key, window);
    }
    window.bytes += bytes;
    const megabytes = Math.floor(window.bytes / 1_000_000);
    if (megabytes < this.gate.limits().megabytes || megabytes < window.told * 2) return;
    window.told = Math.max(megabytes, 1);
    alertSuperAdmin(this.logger, `much data opened in an hour by ${userId ? `member ${userId}` : `IP ${ip}`}`, { kind: 'DATA', ...(userId ? { userId } : { ip }), number: megabytes });
  }

  /** Also called by the tests. */
  async flush(): Promise<void> {
    if (this.counted.size === 0) return;
    const rows = [...this.counted.values()];
    this.counted = new Map();
    try {
      await this.database.run(SYSTEM, async (db) => {
        for (let i = 0; i < rows.length; i += 500) {
          const part = rows.slice(i, i + 500);
          // The account may be gone meanwhile: then it is nobody's any more.
          await db.$executeRaw`
            INSERT INTO api_use (day, user_id, route, count, refused, ms, bytes, last_at)
            SELECT r.day::date, u.id, r.route, sum(r.count)::int, sum(r.refused)::int, sum(r.ms), sum(r.bytes), max(r.last_at)
            FROM jsonb_to_recordset(${JSON.stringify(part.map((r) => ({ day: r.day, user_id: r.userId, route: r.route, count: r.count, refused: r.refused, ms: r.ms, bytes: r.bytes, last_at: r.lastAt })))}::jsonb)
              AS r(day text, user_id uuid, route text, count int, refused int, ms bigint, bytes bigint, last_at timestamptz)
            LEFT JOIN users u ON u.id = r.user_id
            GROUP BY 1, 2, 3
            ON CONFLICT (day, user_id, route) DO UPDATE SET count = api_use.count + EXCLUDED.count, refused = api_use.refused + EXCLUDED.refused,
              ms = api_use.ms + EXCLUDED.ms, bytes = api_use.bytes + EXCLUDED.bytes, last_at = GREATEST(api_use.last_at, EXCLUDED.last_at)`;
        }
      });
    } catch {
      this.logger.warn('the use of the API could not be written');
    }
  }

  /** 30 days of use, 90 days of alerts and of opened connections. */
  private async sweep(): Promise<void> {
    this.swept = Date.now();
    const before = (days: number) => new Date(Date.now() - days * 24 * HOUR_MS);
    await this.database.run(SYSTEM, async (db) => {
      await db.apiUse.deleteMany({ where: { day: { lt: before(31) } } });
      await db.alert.deleteMany({ where: { lastAt: { lt: before(90) } } });
      await db.blockedIp.deleteMany({ where: { OR: [{ openedAt: { lt: before(90) } }, { until: { lt: before(90) } }] } });
    });
  }

  /** The busiest members, or the busiest routes. */
  async busiest(admin: AuthMember, by: 'member' | 'route', days: number): Promise<UseRow[]> {
    return this.read(admin, by, days, Prisma.empty, BUSIEST);
  }

  /** One member: day by day and what he used; or one route: who used it. */
  async one(admin: AuthMember, of: { member: string | null } | { route: string }, days: number): Promise<UseOne> {
    const which = 'route' in of ? Prisma.sql`AND a.route = ${of.route}` : of.member === null ? Prisma.sql`AND a.user_id IS NULL` : Prisma.sql`AND a.user_id = ${of.member}::uuid`;
    const [rows, perDay] = await Promise.all([
      this.read(admin, 'route' in of ? 'member' : 'route', days, which, MOST_LINES),
      this.database.run({ kind: 'member', userId: admin.userId, role: admin.role }, (db) => db.$queryRaw<{ day: string; count: number }[]>`
        SELECT a.day::text AS day, sum(a.count)::int AS count FROM api_use a WHERE a.day > ${this.first(days)}::date ${which} GROUP BY a.day ORDER BY a.day DESC`),
    ]);
    return { days: perDay, rows };
  }

  /** The day before the first one that counts. */
  private first(days: number): string {
    return indiaDay(new Date(Date.now() - days * 24 * HOUR_MS));
  }

  private async read(admin: AuthMember, by: 'member' | 'route', days: number, which: Prisma.Sql, most: number): Promise<UseRow[]> {
    const what = by === 'member' ? Prisma.sql`a.user_id` : Prisma.sql`a.route`;
    type Row = { id: string | null; fullName: string | null; role: AccountRole | null; route: string | null; count: number; refused: number; bytes: number; ms: number; lastAt: Date };
    // Super Admin does not see the test accounts here (row-level security of users): their rows go with them.
    const rows = await this.database.run({ kind: 'member', userId: admin.userId, role: admin.role }, (db) => db.$queryRaw<Row[]>`
      SELECT ${by === 'member' ? Prisma.sql`u.id, u.full_name AS "fullName", u.role, NULL AS route` : Prisma.sql`NULL AS id, NULL AS "fullName", NULL AS role, a.route`},
        sum(a.count)::int AS count, sum(a.refused)::int AS refused, sum(a.bytes)::float8 AS bytes, round(sum(a.ms) / sum(a.count))::int AS ms, max(a.last_at) AS "lastAt"
      FROM api_use a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.day > ${this.first(days)}::date AND (a.user_id IS NULL OR u.id IS NOT NULL) ${which}
      GROUP BY ${what}${by === 'member' ? Prisma.sql`, u.id, u.full_name, u.role` : Prisma.empty}
      ORDER BY count DESC, 1, 4 LIMIT ${most}`);
    return rows.map(({ id, fullName, role, route, lastAt, ...numbers }) => ({
      ...numbers,
      lastAt: lastAt.toISOString(),
      ...(by === 'member' ? { member: id === null ? null : { id, fullName: fullName ?? '', role: role as AccountRole } } : { route: route ?? '' }),
    }));
  }
}
