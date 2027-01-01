import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { DEMO_ROLES } from '../auth/demo-setting.service.js';
import { HoldsService } from '../auth/holds.service.js';
import { PAGE_SIZE, type StaffRight } from '@aangan/validation';
import { LATE_MS, type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { indiaDay } from '../common/india-day.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, KEEP_PLAN } from '../database/database.service.js';
import { type AccountStatus, Prisma } from '../generated/prisma/client.js';
import { openContact } from '../tickets/ticket-shapes.js';
import { AuditLogService, type AuditRow } from './audit-log.service.js';
import { SOON_DAYS } from './demo.service.js';
import { A_MEMBER, actorOf, DAY_MS, MEMBER_ROLES, type MemberListView, type MemberRole, ROW, view, weekStart } from './members.service.js';

/** What can wait for Super Admin now. A later Part adds its own kind here (see DECISIONS.md). */
export const TODO_KINDS = ['account', 'listing', 'project', 'ticket', 'complaint', 'rera', 'shop', 'review', 'locker', 'payment', 'ad', 'phone', 'demo'] as const;
export type TodoKind = (typeof TODO_KINDS)[number];

/** One line of "To do today". */
export interface TodoRow {
  /** The item: the account, the property, the RERA number or the phone change. */
  id: string;
  kind: TodoKind;
  /** Null and '': a ticket of somebody without an account who gave no name. */
  memberId: string | null;
  fullName: string;
  email: string | null;
  role: MemberRole | null;
  city: string | null;
  /** Waiting since; for a demo: when it ends. */
  at: string;
}
export interface TodoSummary {
  counts: Record<TodoKind, number>;
  /** Of these: waiting a day or longer. A demo is never late. */
  late: Record<TodoKind, number>;
  /** The longest waiting one; of the demos the first to end. */
  oldest: Record<TodoKind, string | null>;
  /** The first lines of every kind, so a tab on the dashboard opens at once. */
  first: TodoRow[];
}
export interface CityCount {
  city: string;
  members: number;
}
export interface Dashboard {
  total: number;
  newThisWeek: number;
  active: number;
  held: number;
  demo: { running: number; ending: number; ended: number };
  roles: Record<MemberRole, number>;
  /** The biggest cities first; `otherCities` = everybody else. */
  cities: CityCount[];
  otherCities: number;
  /** New members of the last 30 days (India time), oldest day first. */
  joined: { day: string; members: number }[];
  /** Who asked about a property, a project or a shop in the last 30 days: how many a day (Phase 10.14). */
  leads: { day: string; leads: number }[];
  site: SiteNow;
  todo: TodoSummary;
  newest: MemberListView[];
  changes: AuditRow[];
}

/** What stands on the website now or soon, beside the properties (Phase 10.14). */
export interface SiteNow {
  banners: number;
  events: number;
  featured: number;
  /** The banners in their order, then the events by their day. */
  first: { id: string; kind: 'banner' | 'event'; title: { en: string; hi: string | null; gu: string | null }; startsAt: string | null; endsAt: string | null }[];
}

/** New members of a range: every day, or every month ("2026-12-01") when the range is long. */
export interface JoinedView {
  by: 'day' | 'month';
  days: { day: string; members: number }[];
}

/** Lines of every kind on the dashboard; "View all" opens the full list. */
const FIRST_LINES = 6;
const LATEST = 5;
const CITIES = 50;
/** Of "On the website now": so many lines. */
const SITE_LINES = 5;
const CHART_DAYS = 30;
/** A longer range is shown per month: more points than this cannot be told apart. */
const MAX_DAYS = 92;
const ZONE = 'Asia/Kolkata';

type Count = bigint;
interface TodoSql extends Omit<TodoRow, 'at' | 'fullName'> {
  at: Date;
  fullName: string | null;
}

const PERSON = Prisma.sql`u.full_name AS "fullName", u.email, u.role::text AS role, u.city`;
const PERSON_OF = Prisma.sql`w."fullName", w.email, w.role, w.city`;
/** One day in India: from its midnight to the next. */
const dayStart = (day: string) => new Date(`${day}T00:00:00+05:30`);
const between = (column: string, day?: string) => {
  if (!day) return Prisma.sql`true`;
  const from = dayStart(day);
  return Prisma.sql`${Prisma.raw(column)} >= ${from} AND ${Prisma.raw(column)} < ${new Date(from.getTime() + DAY_MS)}`;
};

/** No active staff member has this right: then the work of the team waits for Super Admin. */
const nobodyFor = (right: StaffRight) => Prisma.sql`NOT EXISTS (SELECT 1 FROM users s JOIN staff_roles sr ON sr.id = s.staff_role_id WHERE s.role = 'STAFF' AND s.status = 'ACTIVE' AND NOT s.is_test AND ${right} = ANY (sr.rights))`;

/**
 * Everything that waits, as one list: first what waits for an answer (the longest waiting on top), then the demos that end in
 * the next 3 days (the first to end on top). The same rules as Approvals, RERA numbers, Shops to check, Phone number changes and Demo.
 * Tickets and complaints (Phase 9.11): what the team sent on to him, the tickets he has himself, those nobody took in time; without staff all of them.
 * With a `day` (calendar, Phase 2.8): what came in on that day and still waits, and the demos that end on that day.
 */
function todoSql(now: Date, day?: string): Prisma.Sql {
  const soon = new Date(now.getTime() + SOON_DAYS * DAY_MS);
  const ending = day ? between('demo_ends_at', day) : Prisma.sql`demo_ends_at <= ${soon}`;
  // MATERIALIZED: worked out once. Else the database may do it again for every member (seen with 300 new ones at once).
  // The members are joined once, after that: a join in every part made planning alone twice as slow as reading (29/12/2026).
  return Prisma.sql`(WITH waiting AS MATERIALIZED (
    SELECT 'account' AS kind, 0 AS part, created_at AS at, id, id AS user_id
      FROM users WHERE status = 'PENDING' AND rejected_at IS NULL AND role::text = ANY(${[...MEMBER_ROLES]}) AND ${between('created_at', day)}
    UNION ALL
    SELECT 'listing', 0, l.sent_at, l.id, l.owner_id
      FROM listings l WHERE l.status = 'WAITING' AND l.deleted_at IS NULL AND ${between('l.sent_at', day)}
    UNION ALL
    SELECT 'project', 0, p.sent_at, p.id, c.owner_id
      FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.status = 'WAITING' AND p.deleted_at IS NULL AND ${between('p.sent_at', day)}
    UNION ALL
    SELECT 'ticket', 0, t.asked_at, t.id, t.user_id
      FROM tickets t WHERE t.merged_into_id IS NULL AND (t.status IN ('NEW', 'OPEN') OR (t.status = 'WAITING' AND t.escalated_to IS NOT NULL)) AND ${between('t.asked_at', day)}
        AND (t.escalated_to IS NOT NULL OR t.assigned_to = app_user_id() OR (t.assigned_to IS NULL AND ((t.answered_at IS NULL AND t.due_at < ${now}) OR ${nobodyFor('tickets.work')})))
        AND NOT EXISTS (SELECT 1 FROM complaints c WHERE c.ticket_id = t.id AND c.done_at IS NULL)
    UNION ALL
    SELECT 'complaint', 0, c.created_at, c.id, COALESCE(c.about_id, c.from_id)
      FROM complaints c WHERE c.done_at IS NULL AND ${between('c.created_at', day)} AND (c.sent_on_at IS NOT NULL OR ${nobodyFor('complaints.work')})
        AND (c.with_id IS NULL OR EXISTS (SELECT 1 FROM complaints w WHERE w.id = c.with_id AND w.done_at IS NOT NULL))
    UNION ALL
    SELECT CASE r.kind WHEN 'SHOP' THEN 'shop' ELSE 'rera' END, 0, r.created_at, r.id, r.user_id
      FROM rera_numbers r WHERE r.status = 'WAITING' AND ${between('r.created_at', day)}
    UNION ALL
    SELECT 'review', 0, r.words_at, r.id, r.from_id
      FROM ratings r WHERE r.words_state = 'WAITING' AND r.taken_out_at IS NULL AND ${between('r.words_at', day)}
    UNION ALL
    SELECT 'locker', 0, d.agreed_at, d.id, d.user_id
      FROM locker_doors d WHERE d.state = 'AGREED' AND ${between('d.agreed_at', day)}
    UNION ALL
    SELECT 'payment', 0, b.sent_at, b.id, b.user_id
      FROM payments b WHERE b.state IN ('WAITING', 'EXPIRED') AND b.provider = 'UPI' AND ${between('b.sent_at', day)}
    UNION ALL
    SELECT 'ad', 0, a.asked_at, a.id, a.owner_id
      FROM site_banners a WHERE a.ask = 'ASKED' AND a.photo_id IS NOT NULL AND a.deleted_at IS NULL AND ${between('a.asked_at', day)}
    UNION ALL
    SELECT 'ad', 0, a.asked_at, a.id, a.owner_id
      FROM site_events a WHERE a.ask = 'ASKED' AND a.ends_at > ${now} AND a.deleted_at IS NULL AND ${between('a.asked_at', day)}
    UNION ALL
    SELECT 'phone', 0, p.created_at, p.id, p.user_id
      FROM phone_changes p WHERE p.status = 'WAITING' AND ${between('p.created_at', day)}
    UNION ALL
    SELECT 'demo', 1, demo_ends_at, id, id
      FROM users WHERE status = 'DEMO' AND demo_ends_at > ${now} AND ${ending} AND role::text = ANY(${[...DEMO_ROLES]})
  ), todo AS MATERIALIZED (
    SELECT t.*, ${PERSON} FROM waiting t LEFT JOIN users u ON u.id = t.user_id WHERE u.status <> 'CLOSED' OR t.kind IN ('ticket', 'complaint')
  ) SELECT * FROM todo)`;
}
const perKind = <R extends { kind: TodoKind }, T>(rows: R[], read: (row?: R) => T) => Object.fromEntries(TODO_KINDS.map((k) => [k, read(rows.find((r) => r.kind === k))])) as Record<TodoKind, T>;
const countsOf = (rows: { kind: TodoKind; n: Count }[]) => perKind(rows, (r) => Number(r?.n ?? 0));
const todoRow = (r: TodoSql): TodoRow => ({
  id: r.id,
  kind: r.kind,
  memberId: r.memberId,
  fullName: r.fullName ?? '',
  email: r.email,
  role: r.role,
  city: r.city,
  at: r.at.toISOString(),
});

/** Super Admin > Home (P1 Dashboard; Phase 2.7): the numbers of the platform and what waits today. Only real data. */
@Injectable()
export class DashboardService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly holds: HoldsService,
    private readonly audit: AuditLogService,
  ) {}

  /** The whole dashboard in one answer: a fixed number of small questions, whatever the number of members. */
  async read(admin: AuthMember): Promise<Dashboard> {
    await this.holds.openDue();
    const now = new Date();
    return this.database.run(actorOf(admin), async (db) => {
      const numbers = await this.numbers(db, now);
      return {
        ...numbers,
        ...(await this.cities(db, numbers.total)),
        joined: await this.joined(db, indiaDay(new Date(now.getTime() - (CHART_DAYS - 1) * DAY_MS)), indiaDay(now)),
        leads: await this.leads(db, now),
        site: await this.site(db, now),
        todo: await this.todoFirst(db, now),
        newest: (await db.user.findMany({ where: A_MEMBER, orderBy: { id: 'desc' }, take: LATEST, select: ROW })).map((row) => ({
          ...view(row, now),
          email: row.email,
        })),
        changes: await this.audit.latest(db, LATEST),
      };
    });
  }

  /** "View all" of the to-do card: the same list, page by page. */
  async todo(admin: AuthMember, input: ListQuery & { kind?: TodoKind; day?: string }): Promise<ListPage<TodoRow>> {
    const now = new Date();
    const all = todoSql(now, input.day);
    const kind = input.kind ? Prisma.sql`t.kind = ${input.kind}` : Prisma.sql`true`;
    return this.database.run(actorOf(admin), async (db) => {
      const read = (from: Prisma.Sql, way: Prisma.Sql, take: number, skip: number) => db.$queryRaw<(TodoSql & { n: Count })[]>`
        SELECT w.id, w.kind, w.at, w.user_id AS "memberId", w.n, ${PERSON_OF}
        FROM (SELECT t.*, count(*) OVER () AS n FROM ${all} t WHERE ${kind}) w
        WHERE ${from}
        ORDER BY w.part ${way}, w.at ${way}, w.id ${way}
        LIMIT ${take} OFFSET ${skip}`;
      // Working out what waits is the expensive part: the first page and how many there are come from one question.
      let first: (TodoSql & { n: Count })[] | null = null;
      const page = await readListPage(
        admin.role,
        input,
        'asc',
        ({ where, orderBy, skip, take }) => {
          if (first) return Promise.resolve(first);
          const up = orderBy.id === 'asc';
          return read(where.id ? Prisma.sql`(w.part, w.at, w.id) ${up ? Prisma.sql`>` : Prisma.sql`<`} (${this.place(input.cursor ?? '')})` : Prisma.sql`true`, up ? Prisma.sql`ASC` : Prisma.sql`DESC`, take, skip);
        },
        async () => {
          if (!input.cursor && !input.end) {
            first = await read(Prisma.sql`true`, Prisma.sql`ASC`, (input.limit ?? PAGE_SIZE) + 1, 0);
            return Number(first[0]?.n ?? 0);
          }
          const [row] = await db.$queryRaw<{ n: Count }[]>`SELECT count(*) AS n FROM ${all} t WHERE ${kind}`;
          return Number(row?.n ?? 0);
        },
      );
      return { ...page, items: await this.named(db, page.items.map(todoRow)) };
    });
  }

  /** The numbers on the tabs of the full list. */
  async todoCounts(admin: AuthMember, day?: string): Promise<TodoSummary['counts']> {
    return this.database.run(actorOf(admin), async (db) =>
      countsOf(await db.$queryRaw<{ kind: TodoKind; n: Count }[]>`SELECT w.kind, count(*) AS n FROM ${todoSql(new Date(), day)} w GROUP BY 1`),
    );
  }

  /** The to-do card for one day of the calendar. */
  todoDay(admin: AuthMember, day: string): Promise<TodoSummary> {
    return this.database.run(actorOf(admin), (db) => this.todoFirst(db, new Date(), day));
  }

  /** The chart for a free range, both days included. */
  joinedBetween(admin: AuthMember, from: string, to: string): Promise<JoinedView> {
    const days = (dayStart(to).getTime() - dayStart(from).getTime()) / DAY_MS + 1;
    if (days < 1) throw new BadRequestException();
    const by = days > MAX_DAYS ? 'month' : 'day';
    return this.database.run(actorOf(admin), async (db) => ({ by, days: await this.joined(db, from, to, by) }));
  }

  /** Where a line stands in the list, also when it was decided meanwhile (so "next page" still goes on from there). */
  private place(id: string): Prisma.Sql {
    return Prisma.sql`
      SELECT CASE WHEN status = 'DEMO' THEN 1 ELSE 0 END, CASE WHEN status = 'DEMO' THEN demo_ends_at ELSE created_at END, id FROM users WHERE id = ${id}::uuid
      UNION ALL SELECT 0, coalesce(sent_at, updated_at), id FROM listings WHERE id = ${id}::uuid
      UNION ALL SELECT 0, coalesce(sent_at, updated_at), id FROM projects WHERE id = ${id}::uuid
      UNION ALL SELECT 0, asked_at, id FROM tickets WHERE id = ${id}::uuid
      UNION ALL SELECT 0, created_at, id FROM complaints WHERE id = ${id}::uuid
      UNION ALL SELECT 0, created_at, id FROM rera_numbers WHERE id = ${id}::uuid
      UNION ALL SELECT 0, words_at, id FROM ratings WHERE id = ${id}::uuid
      UNION ALL SELECT 0, agreed_at, id FROM locker_doors WHERE id = ${id}::uuid
      UNION ALL SELECT 0, sent_at, id FROM payments WHERE id = ${id}::uuid
      UNION ALL SELECT 0, created_at, id FROM phone_changes WHERE id = ${id}::uuid`;
  }

  /** One reading of the members: every number card, the roles and the demo tab. The same rules as Members and Demo. */
  private async numbers(db: Db, now: Date) {
    const soon = new Date(now.getTime() + SOON_DAYS * DAY_MS);
    const groups = await db.$queryRaw<{ role: MemberRole; status: AccountStatus; n: Count; fresh: Count; over: Count; ending: Count }[]>`${KEEP_PLAN}
      SELECT role::text AS role, status::text AS status, count(*) AS n,
        count(*) FILTER (WHERE created_at >= ${weekStart(now)}) AS fresh,
        count(*) FILTER (WHERE demo_ends_at <= ${now}) AS over,
        count(*) FILTER (WHERE demo_ends_at > ${now} AND demo_ends_at <= ${soon}) AS ending
      FROM users WHERE role::text = ANY(${[...MEMBER_ROLES]}) AND NOT is_house AND forgotten_at IS NULL GROUP BY 1, 2`;
    const sum = (pick: (g: (typeof groups)[number]) => boolean, of: 'n' | 'fresh' | 'over' | 'ending' = 'n') => groups.filter(pick).reduce((n, g) => n + Number(g[of]), 0);
    const demo = (g: (typeof groups)[number]) => g.status === 'DEMO';
    return {
      total: sum(() => true),
      newThisWeek: sum(() => true, 'fresh'),
      active: sum((g) => g.status === 'ACTIVE'),
      held: sum((g) => g.status === 'SUSPENDED' || g.status === 'BLOCKED'),
      demo: { running: sum(demo) - sum(demo, 'over'), ending: sum(demo, 'ending'), ended: sum((g) => g.status === 'DEMO_EXPIRED') + sum(demo, 'over') },
      roles: Object.fromEntries(MEMBER_ROLES.map((r) => [r, sum((g) => g.role === r)])) as Record<MemberRole, number>,
    };
  }

  /** A city is typed by the member: "junagadh" and "Junagadh" are one city, written the way most people write it. */
  private async cities(db: Db, total: number): Promise<Pick<Dashboard, 'cities' | 'otherCities'>> {
    const rows = await db.$queryRaw<{ city: string; members: Count }[]>`${KEEP_PLAN}
      SELECT mode() WITHIN GROUP (ORDER BY city) AS city, count(*) AS members
      FROM users WHERE role::text = ANY(${[...MEMBER_ROLES]}) AND NOT is_house AND city IS NOT NULL
      GROUP BY lower(city) ORDER BY 2 DESC, 1 LIMIT ${CITIES}`;
    const cities = rows.map((r) => ({ city: r.city, members: Number(r.members) }));
    return { cities, otherCities: total - cities.reduce((n, c) => n + c.members, 0) };
  }

  private async joined(db: Db, from: string, to: string, by: JoinedView['by'] = 'day'): Promise<Dashboard['joined']> {
    const rows = await db.$queryRaw<{ day: string; members: Count }[]>`${KEEP_PLAN}
      WITH days AS (SELECT generate_series(date_trunc(${by}, ${from}::date::timestamp), ${to}::date::timestamp, ('1 ' || ${by})::interval)::date AS day),
      new AS (
        SELECT date_trunc(${by}, created_at AT TIME ZONE ${ZONE})::date AS day, count(*) AS n FROM users
        WHERE role::text = ANY(${[...MEMBER_ROLES]}) AND NOT is_house AND forgotten_at IS NULL AND created_at >= ${dayStart(from)} AND created_at < ${new Date(dayStart(to).getTime() + DAY_MS)} GROUP BY 1
      )
      SELECT to_char(days.day, 'YYYY-MM-DD') AS day, coalesce(new.n, 0) AS members FROM days LEFT JOIN new USING (day) ORDER BY 1`;
    return rows.map((r) => ({ day: r.day, members: Number(r.members) }));
  }

  private async leads(db: Db, now: Date): Promise<Dashboard['leads']> {
    const from = indiaDay(new Date(now.getTime() - (CHART_DAYS - 1) * DAY_MS));
    const rows = await db.$queryRaw<{ day: string; leads: Count }[]>`${KEEP_PLAN}
      WITH days AS (SELECT generate_series(${from}::date::timestamp, ${indiaDay(now)}::date::timestamp, '1 day')::date AS day),
      asked AS (SELECT (created_at AT TIME ZONE ${ZONE})::date AS day, count(*) AS n FROM enquiries WHERE created_at >= ${dayStart(from)} GROUP BY 1)
      SELECT to_char(days.day, 'YYYY-MM-DD') AS day, coalesce(asked.n, 0) AS leads FROM days LEFT JOIN asked USING (day) ORDER BY 1`;
    return rows.map((r) => ({ day: r.day, leads: Number(r.leads) }));
  }

  /** What a visitor sees or will see: switched on, and not over. */
  private async site(db: Db, now: Date): Promise<SiteNow> {
    const rows = await db.$queryRaw<{ id: string | null; kind: 'banner' | 'event' | 'featured'; title: string; hi: string | null; gu: string | null; startsAt: Date | null; endsAt: Date | null; n: Count }[]>`${KEEP_PLAN}
      SELECT w.id::text, w.kind, w.title, w.hi, w.gu, w."startsAt", w."endsAt", w.n FROM (
        SELECT 1 AS part, position::bigint AS place, id, 'banner' AS kind, title, NULL::text AS hi, NULL::text AS gu, NULL::timestamptz AS "startsAt", NULL::timestamptz AS "endsAt", count(*) OVER () AS n
          FROM site_banners WHERE shown AND photo_id IS NOT NULL AND deleted_at IS NULL
        UNION ALL
        SELECT 2, extract(epoch FROM starts_at)::bigint, id, 'event', title_en, title_hi, title_gu, starts_at, ends_at, count(*) OVER ()
          FROM site_events WHERE shown AND deleted_at IS NULL AND ends_at > ${now}
        UNION ALL
        SELECT 3, 0, NULL, 'featured', '', NULL, NULL, NULL, NULL, count(*) FROM featured_spots WHERE ended_at IS NULL AND until > ${now}
      ) w ORDER BY w.part, w.place, w.id`;
    const count = (kind: string) => Number(rows.find((r) => r.kind === kind)?.n ?? 0);
    return {
      banners: count('banner'),
      events: count('event'),
      featured: count('featured'),
      first: rows.flatMap(({ id, kind, title, hi, gu, startsAt, endsAt }) => (id && kind !== 'featured' ? [{ id, kind, title: { en: title, hi, gu }, startsAt: startsAt?.toISOString() ?? null, endsAt: endsAt?.toISOString() ?? null }] : [])).slice(0, SITE_LINES),
    };
  }

  /** Somebody without an account: the name he gave stands sealed in his ticket. */
  private async named(db: Db, rows: TodoRow[]): Promise<TodoRow[]> {
    const without = rows.filter((r) => r.kind === 'ticket' && !r.memberId).map((r) => r.id);
    if (without.length === 0) return rows;
    const found = await db.ticket.findMany({ where: { id: { in: without } }, select: { id: true, contactEncrypted: true } });
    const names = new Map(found.map((t) => [t.id, openContact(this.config.hashSecret, t.contactEncrypted)?.name ?? '']));
    return rows.map((r) => (names.has(r.id) ? { ...r, fullName: names.get(r.id) ?? '' } : r));
  }

  private async todoFirst(db: Db, now: Date, day?: string): Promise<TodoSummary> {
    const rows = await db.$queryRaw<(TodoSql & { n: Count; late: Count })[]>`${KEEP_PLAN}
      SELECT w.id, w.kind, w.at, w.user_id AS "memberId", w.n, w.late, ${PERSON_OF}
      FROM (
        SELECT t.*, count(*) OVER (PARTITION BY kind) AS n,
          count(*) FILTER (WHERE part = 0 AND at <= ${new Date(now.getTime() - LATE_MS)}) OVER (PARTITION BY kind) AS late,
          row_number() OVER (PARTITION BY kind ORDER BY at, id) AS line FROM ${todoSql(now, day)} t
      ) w
      WHERE w.line <= ${FIRST_LINES} ORDER BY w.part, w.at, w.id`;
    return {
      counts: countsOf(rows),
      late: perKind(rows, (r) => Number(r?.late ?? 0)),
      // The first line of a kind is its oldest.
      oldest: perKind(rows, (r) => r?.at.toISOString() ?? null),
      first: await this.named(db, rows.map(todoRow)),
    };
  }
}
