import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ComplaintEnd, ComplaintKind, ReportReason } from '@aangan/validation';
import { teamNames } from '../account/deciders.js';
import { actorOf, memberEntry, type MemberRole, withTests } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { timeId } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type AdminListingLine, AdminListingsService } from '../listings/admin-listings.service.js';
import { aanganLog, TITLE, titleOf } from '../listings/listing-log.js';
import { refuse } from '../listings/listing-refusal.js';
import { LiveEvents } from '../live/live-events.js';
import { TeamTicketsService } from '../tickets/team-tickets.service.js';
import { TicketNewsService } from '../tickets/ticket-news.service.js';
import { openTicket, sealTicket } from '../tickets/ticket-shapes.js';

export const COMPLAINT_VIEWS = ['OPEN', 'SENT', 'DONE'] as const;
export type ComplaintView = (typeof COMPLAINT_VIEWS)[number];
/** Decided here, or on the page of the property (DOWN, KEPT). */
type ComplaintOutcome = ComplaintEnd | 'DOWN' | 'KEPT';
interface Person {
  id: string;
  name: string;
  role: MemberRole;
  city: string | null;
}
export interface ComplaintLine {
  id: string;
  kind: ComplaintKind;
  /** Of a property. */
  reason: ReportReason | null;
  /** The first one who complained; so many did. */
  from: Person | null;
  count: number;
  about: Person | null;
  listing: AdminListingLine | null;
  words: string | null;
  sentOn: boolean;
  outcome: ComplaintOutcome | null;
  at: string;
  doneAt: string | null;
}
export interface ComplaintFull extends ComplaintLine {
  /** Super Admin looks at one of a test account: that has no page of a member. */
  test: boolean;
  /** Everybody who said it. */
  said: { id: string; from: Person | null; reason: ReportReason | null; words: string | null; at: string }[];
  /** The ticket it came with, when he may open it. */
  ticket: { id: string; number: number } | null;
  sentOnWords: string | null;
  /** What was said before about the same member, the newest first. */
  before: { id: string; kind: ComplaintKind; outcome: ComplaintOutcome | null; at: string }[];
  /** So many of them in all, and so many where something was wrong. */
  beforeCount: number;
  beforeBad: number;
  /** Of a complaint about unfair stars: those he has. */
  ratings: { id: string; stars: number; points: string[]; at: string; since: string; given: number; low: number; name: string | null; out: boolean }[];
  /** What can be done now, for this person. */
  ends: ComplaintEnd[];
  days: number | null;
  doneBy: string | null;
  doneWords: string | null;
}
export interface Decision {
  outcome: ComplaintEnd;
  /** For the change log; the owner of a hidden property and a suspended member read it too. */
  reason: string;
  /** To the member it is about, with WARNED. */
  warning?: string;
  /** His own words to who complained, under the answer that goes out by itself. */
  answer?: string;
  days?: number;
  ratingId?: string;
}

/** The queue: the first one about each property stands for all of them. */
const OPEN_COMPLAINT = { doneAt: null, sentOnAt: null, OR: [{ withId: null }, { with: { doneAt: { not: null } } }] } satisfies Prisma.ComplaintWhereInput;
const VIEW: Record<ComplaintView, Prisma.ComplaintWhereInput> = {
  OPEN: OPEN_COMPLAINT,
  SENT: { ...OPEN_COMPLAINT, sentOnAt: { not: null } },
  DONE: { doneAt: { not: null }, withId: null },
};
const BAD = ['WARNED', 'HIDDEN', 'SUSPENDED', 'DOWN'];
const MOST = 5;
const PREVIEW = 160;
const WHO = { select: { id: true, fullName: true, role: true, city: true } } as const;
const ROW = {
  from: WHO,
  about: { select: { ...WHO.select, status: true } },
  report: { select: { note: true } },
  listing: { select: { id: true, status: true, heldAt: true, deletedAt: true, ownerId: true, ...TITLE } },
} satisfies Prisma.ComplaintInclude;
type Row = Prisma.ComplaintGetPayload<{ include: typeof ROW }>;

const person = (p: { id: string; fullName: string; role: string; city: string | null } | null): Person | null => p && { id: p.id, name: p.fullName, role: p.role as MemberRole, city: p.city };

/**
 * One queue for every complaint (P7 "Complaint aur report"; Phase 9.9): what was said, what Aangan did, and the answer to who complained. Neither of the
 * two ever learns from us who the other one is. The steps themselves (hide, take stars out, write to a member) are functions of the database, which ask again.
 */
@Injectable()
export class ComplaintsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly listings: AdminListingsService,
    private readonly live: LiveEvents,
    private readonly news: TicketNewsService,
    private readonly tickets: TeamTicketsService,
  ) {}

  /** `test`: those of the test accounts, for Super Admin. */
  numbers(by: AuthMember, test: boolean): Promise<{ open: number; sent: number }> {
    const only = test && { isTest: true };
    return this.database.run(test ? withTests(by) : actorOf(by), async (db) => ({ open: await db.complaint.count({ where: { ...VIEW.OPEN, ...only } }), sent: await db.complaint.count({ where: { ...VIEW.SENT, ...only } }) }));
  }

  list(by: AuthMember, view: ComplaintView, kind: ComplaintKind | undefined, test: boolean, page: ListQuery): Promise<ListPage<ComplaintLine>> {
    const where: Prisma.ComplaintWhereInput = { AND: [VIEW[view], kind ? { kind } : {}, test ? { isTest: true } : {}] };
    return this.database.run(test ? withTests(by) : actorOf(by), async (db) => {
      const found = await readListPage(
        by.role,
        page,
        // Who waits longest stands on top; of the decided ones the newest.
        view === 'DONE' ? 'desc' : 'asc',
        ({ where: from, ...rest }) => db.complaint.findMany({ where: { AND: [where, from] }, ...rest, include: { ...ROW, _count: { select: { others: true } } } }),
        () => db.complaint.count({ where }),
      );
      const lines = await this.listings.lines(db, by, found.items.flatMap((c) => c.listingId ?? []));
      return { ...found, items: found.items.map((c) => ({ ...this.line(c, lines), words: this.words(c)?.slice(0, PREVIEW) ?? null, count: c._count.others + 1 })) };
    });
  }

  one(by: AuthMember, id: string): Promise<ComplaintFull> {
    return this.database.run(withTests(by), async (db) => {
      const row = await this.find(db, id);
      const said = [row, ...(await db.complaint.findMany({ where: { withId: row.id }, orderBy: { id: 'asc' }, take: 50, include: ROW }))];
      const lines = await this.listings.lines(db, by, row.listingId ? [row.listingId] : []);
      const same: Prisma.ComplaintWhereInput = { aboutId: row.aboutId, id: { notIn: said.map((s) => s.id) }, withId: null };
      const before = row.aboutId ? await db.complaint.findMany({ where: same, orderBy: { id: 'desc' }, take: MOST, select: { id: true, kind: true, outcome: true, createdAt: true } }) : [];
      const ratings = row.kind === 'RATING' && !row.doneAt
        ? await db.$queryRaw<{ id: string; stars: number; points: string[]; at: Date; since: Date; given: number; low: number; name: string | null; taken_out: boolean; words: string | null }[]>`SELECT id::text, stars, points, at, since, given, low, name, taken_out, words FROM app_complaint_ratings(${row.id}::uuid)`
        : [];
      // Opens only what he may see: a ticket of a colleague stays his.
      const ticket = row.ticketId ? await db.ticket.findFirst({ where: { id: row.ticketId }, select: { id: true, number: true } }) : null;
      return {
        ...this.line(row, lines),
        words: this.words(row),
        test: row.isTest && by.role === 'SUPER_ADMIN',
        count: said.length,
        said: said.map((s) => ({ id: s.id, from: person(s.from), reason: s.reason as ReportReason | null, words: this.words(s), at: s.createdAt.toISOString() })),
        ticket,
        sentOnWords: openTicket(this.config.hashSecret, row.sentOnWords),
        before: before.map((b) => ({ id: b.id, kind: b.kind as ComplaintKind, outcome: b.outcome as ComplaintOutcome | null, at: b.createdAt.toISOString() })),
        beforeCount: before.length < MOST ? before.length : await db.complaint.count({ where: same }),
        beforeBad: before.length > 0 ? await db.complaint.count({ where: { ...same, outcome: { in: BAD } } }) : 0,
        ratings: ratings.map(({ taken_out, at, since, ...r }) => ({ ...r, at: at.toISOString(), since: since.toISOString(), out: taken_out })),
        ends: this.ends(by, row, ratings.some((r) => !r.taken_out)),
        days: row.days,
        doneBy: (await teamNames(db, [row.doneBy])).get(row.doneBy) ?? null,
        doneWords: openTicket(this.config.hashSecret, row.doneWords),
      };
    });
  }

  /** What was told on the phone, or in a ticket about something else, becomes a complaint. */
  async add(by: AuthMember, ticketId: string, kind: ComplaintKind, whom: { phone?: string; email?: string }): Promise<{ id: string }> {
    const id = timeId();
    await this.database.run(withTests(by), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ticket'), hashtext(${ticketId}))`;
      const ticket = await db.ticket.findFirst({
        where: { id: ticketId, mergedIntoId: null },
        select: { id: true, number: true, userId: true, listingId: true, status: true, complaints: { where: { doneAt: null }, select: { id: true } }, messages: { where: { wordsEncrypted: { not: null }, internal: false }, orderBy: { id: 'asc' }, take: 1, select: { wordsEncrypted: true } } },
      });
      if (!ticket) throw refuse('TICKET_GONE', HttpStatus.NOT_FOUND);
      if (ticket.complaints.length > 0) throw refuse('COMPLAINT_THERE', HttpStatus.CONFLICT);
      if (ticket.status === 'CLOSED') throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
      const listing = kind === 'LISTING' && ticket.listingId ? await db.listing.findFirst({ where: { id: ticket.listingId, deletedAt: null }, select: { id: true, ownerId: true } }) : null;
      // Stars of his own; else about a property that the ticket names, or about somebody.
      const about = listing || kind === 'RATING' ? null : await this.tickets.find(db, whom);
      if (kind === 'LISTING' ? !listing : kind === 'RATING' ? !ticket.userId : (whom.phone ?? whom.email) && !about) throw refuse('COMPLAINT_NOBODY', HttpStatus.CONFLICT);
      if ((about?.id ?? listing?.ownerId) && (about?.id ?? listing?.ownerId) === ticket.userId) throw refuse('COMPLAINT_NOBODY', HttpStatus.CONFLICT);
      await db.complaint.create({ data: { id, kind, fromId: ticket.userId, aboutId: about?.id, listingId: listing?.id, reason: listing && 'OTHER', ticketId, words: ticket.messages[0]?.wordsEncrypted }, select: { id: true } });
      await this.log(db, by, 'complaint.add', about?.id ?? listing?.ownerId ?? null, id, { complaint: kind, ticket: ticket.number });
    });
    this.live.tell(by.userId, 'approvals');
    return { id };
  }

  /** The member did not say who it is, or we did not know. */
  async about(by: AuthMember, id: string, whom: { phone?: string; email?: string }): Promise<void> {
    await this.database.run(withTests(by), async (db) => {
      const row = await this.open(db, id);
      const about = await this.tickets.find(db, whom);
      if (!about || about.id === row.fromId) throw refuse('COMPLAINT_NOBODY', HttpStatus.CONFLICT);
      if (row.aboutId || row.kind === 'RATING') throw refuse('COMPLAINT_CHANGED', HttpStatus.CONFLICT);
      await db.complaint.update({ where: { id: row.id }, data: { aboutId: about.id }, select: { id: true } });
      await this.log(db, by, 'complaint.about', about.id, row.id, { complaint: row.kind });
    });
  }

  /** Too big for him: Super Admin decides (P7 "escalate"). It stays in the queue of the team, marked. */
  async sendOn(by: AuthMember, id: string, words: string): Promise<void> {
    const test = await this.database.run(withTests(by), async (db) => {
      const row = await this.open(db, id);
      if (row.sentOnAt) throw refuse('COMPLAINT_CHANGED', HttpStatus.CONFLICT);
      await db.complaint.update({ where: { id: row.id }, data: { sentOnAt: new Date(), sentOnWords: sealTicket(this.config.hashSecret, words) }, select: { id: true } });
      await this.log(db, by, 'complaint.send_on', row.aboutId, row.id, { complaint: row.kind });
      return row.isTest;
    });
    this.live.tell(by.userId, 'approvals');
    if (test) return;
    const admins = await this.database.run({ kind: 'system', reason: 'who hears of a complaint' }, (db) => db.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } }));
    for (const admin of admins) this.live.tell(admin.id, 'approvals');
  }

  /** What Aangan does, the answer to everybody who complained, and the record of it: all or nothing. */
  async decide(by: AuthMember, id: string, { outcome, reason, warning, answer, days, ratingId }: Decision): Promise<void> {
    const seal = (text: string | undefined) => (text ? sealTicket(this.config.hashSecret, text) : null);
    const done = await this.database.run(withTests(by), async (db) => {
      const row = await this.open(db, id);
      const more = await db.complaint.findMany({ where: { withId: row.id, doneAt: null }, orderBy: { id: 'asc' }, select: { id: true, reportId: true } });
      if (outcome !== 'RATING_OUT' && !this.ends(by, row, false).includes(outcome)) throw refuse('COMPLAINT_CHANGED', HttpStatus.CONFLICT);
      const mails: { userId: string; ticket: { id: string; number: number }; words: string | null; solved: boolean }[] = [];
      const tell = async (complaint: string, toAbout: boolean, event: string, words: string | undefined) => {
        const [got] = await db.$queryRaw<{ ticket: string; number: number; member: string }[]>`SELECT ticket::text, number, member::text
          FROM app_complaint_tell(${complaint}::uuid, ${toAbout}, ${timeId()}::uuid, ${timeId()}::uuid, ${event}, ${row.listing ? titleOf(row.listing) : null}, ${seal(words)})`;
        if (got) mails.push({ userId: got.member, ticket: { id: got.ticket, number: got.number }, words: words ?? null, solved: !toAbout });
        return Boolean(got);
      };
      if (outcome === 'WARNED' && !(await tell(row.id, true, 'WARNING', warning))) throw refuse('COMPLAINT_NOBODY', HttpStatus.CONFLICT);
      if (outcome === 'HIDDEN') {
        const [hid] = await db.$queryRaw<{ ok: boolean }[]>`SELECT app_complaint_hide(${row.id}::uuid, ${reason}) AS ok`;
        if (!hid?.ok || !row.listing) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
        await aanganLog(db, by, 'listing.hide', row.listing.ownerId, row.listing, reason);
      }
      if (outcome === 'SUSPENDED') {
        const [held] = await db.$queryRaw<{ was: string | null }[]>`SELECT app_help_suspend(${row.aboutId}::uuid, ${days}::int) AS was`;
        if (!held?.was || !row.aboutId) throw refuse('COMPLAINT_CHANGED', HttpStatus.CONFLICT);
        await writeAudit(db, memberEntry(by, 'member.suspend', row.aboutId, { from: held.was, to: 'SUSPENDED', days: days ?? null, reason }));
      }
      if (outcome === 'RATING_OUT') {
        const [out] = ratingId ? await db.$queryRaw<{ ok: boolean }[]>`SELECT app_complaint_rating_out(${row.id}::uuid, ${ratingId}::uuid) AS ok` : [];
        if (!out?.ok) throw refuse('COMPLAINT_CHANGED', HttpStatus.CONFLICT);
      }
      const about = row.kind === 'LISTING' ? 'REPORT' : 'COMPLAINT';
      const event = `${about}_${outcome === 'NOTHING' ? 'NONE' : row.kind === 'LISTING' && (outcome === 'HIDDEN' || outcome === 'SUSPENDED') ? 'DOWN' : 'DONE'}`;
      for (const one of [row, ...more]) await tell(one.id, false, event, answer);
      const now = new Date();
      const ids = [row, ...more].map((c) => c.id);
      await db.complaint.updateMany({ where: { id: { in: ids } }, data: { outcome, days: outcome === 'SUSPENDED' ? days : null, doneWords: seal(reason), doneBy: by.userId, doneAt: now } });
      // The same report also stands on the page of the property.
      const reports = [row, ...more].flatMap((c) => c.reportId ?? []);
      if (reports.length > 0) await db.listingReport.updateMany({ where: { id: { in: reports }, outcome: null }, data: { outcome: outcome === 'HIDDEN' || outcome === 'SUSPENDED' ? 'DOWN' : 'KEPT', doneAt: now } });
      await this.log(db, by, 'complaint.decide', row.aboutId, row.id, { complaint: row.kind, outcome, ...(row.listing && { property: titleOf(row.listing) }), ...(outcome === 'SUSPENDED' && days && { days }), reason });
      return { mails, owner: outcome === 'HIDDEN' ? row.listing?.ownerId : null, held: outcome === 'SUSPENDED' ? row.aboutId : null };
    });
    for (const m of done.mails) {
      this.news.toMember(m.userId);
      void this.news.mail(m.userId, m.ticket, m.words, m.solved);
    }
    if (done.owner) this.live.tell(done.owner, 'listings');
    if (done.held) this.live.tell(done.held, 'session');
    this.live.tell(by.userId, 'approvals');
  }

  /** A suspension of Super Admin has his own rules and code: he does it on the page of the member, and says "taken care of" here. */
  private ends(by: AuthMember, row: Row, stars: boolean): ComplaintEnd[] {
    if (row.doneAt) return [];
    const there = row.about !== null && row.about.status !== 'CLOSED';
    const up = row.listing?.status === 'LIVE' && !row.listing.heldAt && !row.listing.deletedAt;
    const may: Record<ComplaintEnd, boolean> = {
      RATING_OUT: stars,
      HIDDEN: up,
      WARNED: there,
      SUSPENDED: there && by.role === 'STAFF' && by.rights.includes('members.suspend') && ['PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED'].includes(row.about?.status ?? ''),
      DONE: true,
      NOTHING: true,
    };
    return (Object.keys(may) as ComplaintEnd[]).filter((end) => may[end]);
  }

  /** The complaint, or the first one about the same property that is still open. */
  private async find(db: Db, id: string): Promise<Row> {
    const row = await db.complaint.findUnique({ where: { id }, include: { ...ROW, with: { select: { id: true, doneAt: true } } } });
    if (!row) throw refuse('COMPLAINT_GONE', HttpStatus.NOT_FOUND);
    return row.with && !row.doneAt && !row.with.doneAt ? this.find(db, row.with.id) : row;
  }

  /** Two of the team at the same moment go one after the other. */
  private async open(db: Db, id: string): Promise<Row> {
    const { id: first } = await this.find(db, id);
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('complaint'), hashtext(${first}))`;
    const row = await this.find(db, first);
    if (row.doneAt) throw refuse('COMPLAINT_CHANGED', HttpStatus.CONFLICT);
    return row;
  }

  private words(row: { words: string | null; report: { note: string | null } | null }): string | null {
    return openTicket(this.config.hashSecret, row.words) ?? row.report?.note ?? null;
  }

  private line(row: Row, lines: Map<string, AdminListingLine>): Omit<ComplaintLine, 'words' | 'count'> {
    return {
      id: row.id,
      kind: row.kind as ComplaintKind,
      reason: row.reason as ReportReason | null,
      from: person(row.from),
      about: person(row.about),
      listing: (row.listingId && lines.get(row.listingId)) || null,
      sentOn: row.sentOnAt !== null,
      outcome: row.outcome as ComplaintOutcome | null,
      at: row.createdAt.toISOString(),
      doneAt: row.doneAt?.toISOString() ?? null,
    };
  }

  /** On the member it is about; when nobody is known yet, on the complaint itself. */
  private log(db: Db, by: AuthMember, action: AuditAction, about: string | null, id: string, details: Prisma.InputJsonObject): Promise<void> {
    return writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action, entityType: about ? 'user' : 'complaint', entityId: about ?? id, details });
  }
}
