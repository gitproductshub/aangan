import { Injectable } from '@nestjs/common';
import type { StaffRight } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { indiaDay } from '../common/india-day.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { OPEN_PAIR, POOR } from '../listings/listing-checks.service.js';
import { type TeamTicketLine, TeamTicketsService } from '../tickets/team-tickets.service.js';

/** One line of "To do today". */
interface WaitingWork {
  kind: WorkKind;
  n: number;
  /** A ticket after its promised time; anything else that waits a day or longer. */
  late: number;
  /** Waiting since; of the free days: when the first ones end; null where nothing has a time. */
  oldest: string | null;
}
interface TeamPerson {
  id: string;
  name: string;
  /** Key of a role of the PDF, else the name Super Admin gave; null = Super Admin. */
  role: string | null;
  open: number;
  late: number;
  solved: number;
}
export interface StaffToday {
  /** Only the kinds of his rights; null = none of them has work that comes in. */
  todo: WaitingWork[] | null;
  mine: { n: number; first: TeamTicketLine[] } | null;
  /** Only for who gives out the tickets. */
  team: { free: number; people: TeamPerson[] } | null;
}

const DAY_LATE = "at <= now() - interval '1 day'";
const badge = (kind: 'RERA' | 'SHOP') => `SELECT r.created_at AS at, false AS over FROM rera_numbers r JOIN users u ON u.id = r.user_id AND u.status <> 'CLOSED' WHERE r.kind = '${kind}' AND r.status = 'WAITING'`;
/** What waits, each with the right that opens it; the same rules as the pages where it is done. `at` = waiting since, `over` = late by a rule of its own. */
const WORK = {
  // Only those that nobody has: his own stand in their own card.
  ticket: {
    right: 'tickets.work',
    late: 'over',
    from: `SELECT t.asked_at AS at, t.answered_at IS NULL AND t.due_at < now() AS over FROM tickets t WHERE t.assigned_to IS NULL AND t.merged_into_id IS NULL AND t.status IN ('NEW', 'OPEN')
      AND NOT EXISTS (SELECT 1 FROM complaints c WHERE c.ticket_id = t.id AND c.done_at IS NULL)`,
  },
  complaint: {
    right: 'complaints.work',
    late: DAY_LATE,
    from: `SELECT c.created_at AS at, false AS over FROM complaints c WHERE c.done_at IS NULL AND c.sent_on_at IS NULL AND (c.with_id IS NULL OR EXISTS (SELECT 1 FROM complaints w WHERE w.id = c.with_id AND w.done_at IS NOT NULL))`,
  },
  listing: { right: 'listings.approve', late: DAY_LATE, from: `SELECT l.sent_at AS at, false AS over FROM listings l JOIN users u ON u.id = l.owner_id AND u.status <> 'CLOSED' WHERE l.status = 'WAITING' AND l.deleted_at IS NULL` },
  rera: { right: 'verify.rera', late: DAY_LATE, from: badge('RERA') },
  shop: { right: 'verify.vendor', late: DAY_LATE, from: badge('SHOP') },
  phone: { right: 'members.phone', late: DAY_LATE, from: `SELECT p.created_at AS at, false AS over FROM phone_changes p JOIN users u ON u.id = p.user_id AND u.status <> 'CLOSED' WHERE p.status = 'WAITING'` },
  // The 24 hours of the plan are over: nobody looked in time (V5-18). Every row is one of his side, the database keeps it so.
  payment: { right: 'finance.view', late: 'over', from: `SELECT p.sent_at AS at, p.state = 'EXPIRED' AS over FROM payments p WHERE p.provider = 'UPI' AND p.state IN ('WAITING', 'EXPIRED')` },
  // Whom to call: no time, and never late.
  call: { right: 'outreach.work', late: 'over', from: `SELECT NULL::timestamptz AS at, false AS over FROM app_follow_up('TODAY', false)` },
  demo: { right: 'outreach.work', late: 'over', from: `SELECT u.demo_ends_at AS at, false AS over FROM app_follow_up('ENDING', false) f JOIN users u ON u.id = f.id` },
} as const satisfies Record<string, { right: StaffRight; late: string; from: string }>;
type WorkKind = keyof typeof WORK | 'check';
const KINDS = Object.keys(WORK) as (keyof typeof WORK)[];
/** Lines of "My tickets"; the rest is behind "All". */
const LINES = 6;
const PEOPLE = 30;

/** Home of staff (P7 Dashboard; Phase 9.11): what to do today, his own tickets with their time, and for a lead the work of the team. */
@Injectable()
export class StaffTodayService {
  constructor(
    private readonly database: DatabaseService,
    private readonly tickets: TeamTicketsService,
  ) {}

  read(by: AuthMember): Promise<StaffToday> {
    const may = (right: StaffRight) => by.rights.includes(right);
    return this.database.run(actorOf(by), async (db) => ({
      todo: await this.todo(db, may),
      mine: may('tickets.work') ? await this.tickets.mineFirst(db, by, LINES) : null,
      team: may('tickets.work') && may('tickets.lead') ? await this.team(db) : null,
    }));
  }

  /** Who waits longest first; what has no time after that; free days that end last. */
  private async todo(db: Db, may: (right: StaffRight) => boolean): Promise<WaitingWork[] | null> {
    const kinds = KINDS.filter((kind) => may(WORK[kind].right));
    const parts = kinds.map((kind) => `SELECT '${kind}' AS kind, count(*)::int AS n, count(*) FILTER (WHERE ${WORK[kind].late})::int AS late, min(at) AS oldest FROM (${WORK[kind].from}) w`);
    const rows = parts.length > 0 ? await db.$queryRaw<{ kind: WorkKind; n: number; late: number; oldest: Date | null }[]>(Prisma.raw(parts.join(' UNION ALL '))) : [];
    if (may('listings.check')) rows.push({ kind: 'check', n: (await db.listingDouble.count({ where: OPEN_PAIR })) + (await db.listing.count({ where: POOR })), late: 0, oldest: null });
    if (rows.length === 0) return null;
    const place = (r: { kind: WorkKind; oldest: Date | null }) => (r.kind === 'demo' ? Number.POSITIVE_INFINITY : (r.oldest?.getTime() ?? Number.MAX_VALUE));
    return rows.sort((a, b) => (place(a) < place(b) ? -1 : place(a) > place(b) ? 1 : 0)).map((r) => ({ ...r, oldest: r.oldest?.toISOString() ?? null }));
  }

  /** The fullest hands on top. Super Admin only when he has some himself. */
  private async team(db: Db): Promise<StaffToday['team']> {
    const today = new Date(`${indiaDay(new Date())}T00:00:00+05:30`);
    const [free] = await db.$queryRaw<{ n: number }[]>(Prisma.raw(`SELECT count(*)::int AS n FROM (${WORK.ticket.from}) w`));
    const people = await db.$queryRaw<TeamPerson[]>`
      SELECT p.id::text, p.name, COALESCE(p.role_key, NULLIF(p.role_name, '')) AS role, p.waiting AS open, COALESCE(l.n, 0) AS late, COALESCE(r.solved, 0) AS solved
      FROM app_ticket_people() p
        LEFT JOIN app_report_people(${today}) r ON r.id = p.id
        LEFT JOIN (SELECT assigned_to AS id, count(*)::int AS n FROM tickets WHERE status IN ('NEW', 'OPEN', 'WAITING') AND answered_at IS NULL AND due_at < now() GROUP BY 1) l ON l.id = p.id
      WHERE p.waiting > 0 OR p.role_key IS NOT NULL OR p.role_name <> ''
      ORDER BY 4 DESC, 5 DESC, 2, 1 LIMIT ${PEOPLE}`;
    return { free: free?.n ?? 0, people };
  }
}
