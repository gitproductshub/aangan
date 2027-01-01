import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ListingPurpose, ReportReason } from '@aangan/validation';
import { closeAgreements, closeProjects } from '../agreements/agreement-close.js';
import type { AgreementKind, AgreementState } from '../agreements/agreement-state.js';
import { agreementLine, countedTerms, type Terms, VERSIONS } from '../agreements/agreement-view.js';
import { maskEmail } from '../account/account.service.js';
import { maskPhone } from '../account/phone-change.service.js';
import { actorOf, backSince, type MemberRole, withTests } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TestPanelService } from '../auth/test-panel.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { decryptText, timeId } from '../common/crypto.js';
import { LATE_MS, type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { emptyTestPlans } from '../payments/test-plans.js';
import { MyPlanService } from '../plans/my-plan.service.js';
import { memberSearch } from '../search/member-search.js';
import { TicketNewsService } from '../tickets/ticket-news.service.js';
import { aanganLog, TITLE, titleOf } from './listing-log.js';
import { goesLive, type ListingState, markLow, perState, stateSql, stateWhere } from './listing-life.js';
import { ListingFilesService } from './listing-files.service.js';
import { refuse } from './listing-refusal.js';
import { FULL, LINE, type ListingFull, listingFull, type ListingLine, listingLine, type Names, names } from './listing-view.js';
import { type PriceStep, pricesOf } from './open-more.js';

interface ListingOwner {
  id: string;
  fullName: string;
  email: string;
  role: MemberRole;
  city: string | null;
}
export interface AdminListingLine extends ListingLine {
  owner: ListingOwner;
  /** So many members said that something is wrong with it, and nobody looked yet. */
  reports: number;
}
/** One "something is wrong with this property" (Common p3, V3-7; Phase 3.8). Its owner never sees who said it. */
interface Report {
  id: string;
  reason: ReportReason;
  note: string | null;
  at: string;
  by: ListingOwner;
}
interface AdminAgreement {
  id: string;
  number: string;
  kind: AgreementKind;
  state: AgreementState;
  from: string;
  to: string;
  terms: Terms | null;
  at: string;
  validUntil: string | null;
}
export interface AdminListingFull extends ListingFull {
  prices: PriceStep[];
  owner: ListingOwner & { phone: string | null };
  approvedAt: string | null;
  /** Nobody looked at these yet, the oldest first. */
  reports: Report[];
  /** Which broker had it or has it, the newest first (V4-1: the proof comes to Aangan; the record page is Part 10). */
  agreements: AdminAgreement[];
  /** Which broker registered a customer for it, the first one first (V3-9). Who the customer is stays in the book of that broker. */
  /** So many photos the owner may have (his plan, Phase 11.1). */
  photosMost: number;
  claims: { id: string; by: string; at: string }[];
  /** Of a test account ("Switch panel"). */
  test: boolean;
}
export interface AdminListingFilter {
  status?: ListingState;
  purpose?: ListingPurpose;
  typeId?: string;
  /** An area of the list, or "other": written by the owner. */
  areaId?: string;
  q?: string;
  /** Waiting a day or longer. */
  late?: '1';
  reported?: '1';
  /** The properties of the test accounts, and only those; without it none of them. */
  test?: '1';
}
/** The numbers of the Listings card on the dashboard and of the tabs. */
export interface ListingNumbers {
  counts: Record<ListingState, number>;
  /** Everything that was sent once: all but the drafts. */
  total: number;
  /** Live now, per purpose. */
  purposes: Record<ListingPurpose, number>;
  /** Up, and somebody says that something is wrong with it. */
  reported: number;
  /** Went Live in the last 7 days. */
  fresh: number;
  oldestWaitingAt: string | null;
  /** Of the Live ones: the most frequent types and areas; `other*` = all the rest. */
  types: { id: string; name: Names; n: number }[];
  otherTypes: number;
  areas: { id: string; name: Names; n: number }[];
  otherAreas: number;
  newest: AdminListingLine[];
}
export interface Decided {
  done: number;
  /** Decided or taken back meanwhile. */
  skipped: number;
}
export type Decision = 'approve' | 'reject';
/** Who reported a property and has an answer now. */
interface Told {
  userId: string;
  ticket: { id: string; number: number };
}

const OWNER = { owner: { select: { id: true, fullName: true, email: true, role: true, city: true } } } as const satisfies Prisma.ListingInclude;
const OPEN_REPORTS = { outcome: null } as const satisfies Prisma.ListingReportWhereInput;
const REPORTS = { _count: { select: { reports: { where: OPEN_REPORTS } } } } as const satisfies Prisma.ListingInclude;
/** A sold one, or one that its owner is changing, is not up: nothing to do about its reports. */
const REPORTED = { status: 'LIVE', reports: { some: OPEN_REPORTS } } as const satisfies Prisma.ListingWhereInput;
/** More than these say nothing new. */
const MOST_REPORTS = 20;
/** Nothing of a closed account: its owner is gone. */
export const THERE = { deletedAt: null, owner: { status: { not: 'CLOSED' } } } as const satisfies Prisma.ListingWhereInput;
const NEWEST = 5;
const TOP = 5;
const WEEK_MS = 7 * 24 * 3_600_000;

/** Type, place, words of the description, or its owner (name, email, full phone number). */
function listingSearch(hashSecret: string, q: string, staff = false): Prisma.ListingWhereInput {
  const has = { contains: q, mode: 'insensitive' } as const;
  const entry = { is: { OR: [{ nameEn: has }, { nameHi: { contains: q } }, { nameGu: { contains: q } }] } };
  return { OR: [{ type: entry }, { area: entry }, { city: entry }, { areaText: has }, { description: has }, { owner: memberSearch(hashSecret, q, staff) }] };
}

/** Short for staff: the full address stands on the page of the member, by "Show number" (DECISIONS.md, Part 9 rule 9). */
const shown = <T extends { email: string }>(by: AuthMember, who: T): T => (by.role === 'STAFF' ? { ...who, email: maskEmail(who.email) } : who);

/** Super Admin about the properties of members (P1 Listing: approval queue; Phase 3.4), and staff by their rights (Phase 9.7). */
@Injectable()
export class AdminListingsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly live: LiveEvents,
    private readonly files: ListingFilesService,
    private readonly news: TicketNewsService,
    private readonly plan: MyPlanService,
    private readonly tests: TestPanelService,
  ) {}

  /** The waiting ones: the first one first. All others: the newest first. */
  async list(admin: AuthMember, input: ListQuery & AdminListingFilter): Promise<ListPage<AdminListingLine>> {
    const now = new Date();
    const { status, purpose, typeId, areaId, q, late, reported, test } = input;
    const where: Prisma.ListingWhereInput = {
      AND: [
        THERE,
        test ? { isTest: true } : {},
        status ? stateWhere(status, now) : { status: { not: 'DRAFT' } },
        { purpose, typeId },
        areaId === 'other' ? { areaId: null } : { areaId },
        q ? listingSearch(this.config.hashSecret, q, admin.role === 'STAFF') : {},
        reported ? REPORTED : {},
        late ? { sentAt: { lte: new Date(now.getTime() - LATE_MS) } } : {},
      ],
    };
    return this.database.run(test ? withTests(admin) : actorOf(admin), (db) => this.page(db, admin, input, where, status === 'WAITING' ? 'asc' : 'desc', now));
  }

  /** For the global search: everything that was sent once. */
  found(q: string): Prisma.ListingWhereInput {
    return { AND: [THERE, { status: { not: 'DRAFT' } }, listingSearch(this.config.hashSecret, q)] };
  }

  async page(db: Db, admin: AuthMember, input: ListQuery, where: Prisma.ListingWhereInput, order: 'asc' | 'desc', now: Date): Promise<ListPage<AdminListingLine>> {
    const page = await readListPage(
      admin.role,
      input,
      order,
      ({ where: from, ...rest }) => db.listing.findMany({ where: { AND: [where, from] }, ...rest, include: { ...LINE, ...OWNER, ...REPORTS } }),
      () => db.listing.count({ where }),
    );
    return { ...page, items: page.items.map((row) => this.line(admin, row, now)) };
  }

  /** Those with these ids that he may see, as lines of a list. */
  async lines(db: Db, admin: AuthMember, ids: string[]): Promise<Map<string, AdminListingLine>> {
    const rows = ids.length > 0 ? await db.listing.findMany({ where: { id: { in: ids }, ...THERE }, include: { ...LINE, ...OWNER, ...REPORTS } }) : [];
    const now = new Date();
    return new Map(rows.map((row) => [row.id, this.line(admin, row, now)]));
  }

  async one(admin: AuthMember, id: string): Promise<AdminListingFull> {
    const full = await this.database.run(withTests(admin), async (db) => {
      const row = await db.listing.findFirst({ where: { id, ...THERE }, include: { ...FULL, owner: { select: { ...OWNER.owner.select, phoneEncrypted: true } } } });
      if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      const { phoneEncrypted, ...owner } = row.owner;
      const reports = await db.listingReport.findMany({ where: { listingId: id, ...OPEN_REPORTS }, orderBy: { id: 'asc' }, take: MOST_REPORTS, select: { id: true, reason: true, note: true, createdAt: true, from: OWNER.owner } });
      // Staff: neither which brokers registered a customer nor the agreements (Part 9 rule 8).
      const staff = admin.role === 'STAFF';
      const claims = staff ? [] : await db.$queryRaw<{ id: string; broker_name: string; at: Date }[]>`SELECT * FROM claims_of(${id}::uuid) ORDER BY at, id LIMIT ${MOST_REPORTS}`;
      const agreements = staff ? [] : await db.agreement.findMany({ where: { listingId: id }, orderBy: { id: 'desc' }, take: MOST_REPORTS, include: VERSIONS });
      const now = new Date();
      const phone = phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', phoneEncrypted) : null;
      const full = listingFull(this.config.hashSecret, row, now);
      return {
        ...full,
        prices: await pricesOf(db, id, full.purpose),
        owner: shown(admin, { ...owner, role: owner.role as MemberRole, phone: phone && staff ? maskPhone(phone) : phone }),
        approvedAt: row.approvedAt?.toISOString() ?? null,
        reports: reports.map((r) => ({ id: r.id, reason: r.reason as ReportReason, note: r.note, at: r.createdAt.toISOString(), by: shown(admin, { ...r.from, role: r.from.role as MemberRole }) })),
        agreements: agreements.map((a) => {
          const { number, kind, state, at, validUntil } = agreementLine(a, a.fromId, null, now);
          return { id: a.id, number, kind, state, terms: countedTerms(a), at, validUntil, from: a.fromName, to: a.toName };
        }),
        claims: claims.map((c) => ({ id: c.id, by: c.broker_name, at: c.at.toISOString() })),
        test: row.isTest,
      };
    });
    return { ...full, photosMost: await this.plan.photos({ userId: full.owner.id, role: full.owner.role }) };
  }

  /** A fixed number of questions, however many properties there are. */
  async numbers(admin: AuthMember, purpose?: ListingPurpose): Promise<ListingNumbers> {
    const now = new Date();
    return this.database.run(actorOf(admin), async (db) => {
      const from = Prisma.sql`listings l JOIN users u ON u.id = l.owner_id AND u.status <> 'CLOSED' WHERE l.deleted_at IS NULL`;
      const groups = await db.$queryRaw<{ state: ListingState; purpose: ListingPurpose; n: bigint; fresh: bigint; oldest: Date | null }[]>`
        SELECT ${stateSql(now)} AS state, l.purpose, count(*) AS n, count(*) FILTER (WHERE l.approved_at >= ${new Date(now.getTime() - WEEK_MS)}) AS fresh, min(l.sent_at) AS oldest
        FROM ${from} GROUP BY 1, 2`;
      const mine = groups.filter((g) => !purpose || g.purpose === purpose);
      const counts = perState([]);
      for (const g of mine) counts[g.state] += Number(g.n);
      const live = (p: ListingPurpose) => Number(groups.find((g) => g.state === 'LIVE' && g.purpose === p)?.n ?? 0);
      const waiting = mine.flatMap((g) => (g.state === 'WAITING' && g.oldest ? [g.oldest.getTime()] : []));
      const top = async (column: 'type_id' | 'area_id') => {
        const rows = await db.$queryRaw<{ id: string; nameEn: string; nameHi: string | null; nameGu: string | null; n: bigint }[]>`
          SELECT e.id, e.name_en AS "nameEn", e.name_hi AS "nameHi", e.name_gu AS "nameGu", t.n FROM (
            SELECT l.${Prisma.raw(column)} AS id, count(*) AS n FROM ${from} AND ${purpose ? Prisma.sql`l.purpose = ${purpose}` : Prisma.sql`true`} AND ${stateSql(now)} = 'LIVE' AND l.${Prisma.raw(column)} IS NOT NULL GROUP BY 1
          ) t JOIN list_entries e ON e.id = t.id ORDER BY t.n DESC, e.name_en LIMIT ${TOP}`;
        const list = rows.map((r) => ({ id: r.id, name: names(r), n: Number(r.n) }));
        return { list, other: counts.LIVE - list.reduce((n, r) => n + r.n, 0) };
      };
      const [types, areas] = [await top('type_id'), await top('area_id')];
      const newest = await db.listing.findMany({ where: { ...THERE, purpose, status: { not: 'DRAFT' } }, orderBy: { id: 'desc' }, take: NEWEST, include: { ...LINE, ...OWNER, ...REPORTS } });
      const reported = await db.listing.count({ where: { ...THERE, purpose, ...REPORTED } });
      return {
        counts,
        total: Object.values(counts).reduce((a, b) => a + b, 0) - counts.DRAFT,
        purposes: { SELL: live('SELL'), RENT: live('RENT') },
        reported,
        fresh: mine.reduce((n, g) => n + (g.state === 'LIVE' ? Number(g.fresh) : 0), 0),
        oldestWaitingAt: waiting.length > 0 ? new Date(Math.min(...waiting)).toISOString() : null,
        types: types.list,
        otherTypes: types.other,
        areas: areas.list,
        otherAreas: areas.other,
        newest: newest.map((row) => this.line(admin, row, now)),
      };
    });
  }

  /** Approve = Live for 60 days from now. Reject (also one that is Live already) = back to the owner with the reason. */
  async decide(admin: AuthMember, ids: string[], what: Decision, reason: string | null): Promise<Decided> {
    const now = new Date();
    const { changed, told } = await this.database.run(withTests(admin), async (db) => {
      await this.oneByOne(db, ids);
      const told: Told[] = [];
      const rows = await db.listing.updateManyAndReturn({
        where: { id: { in: ids }, ...THERE, status: { in: what === 'approve' ? ['WAITING'] : ['WAITING', 'LIVE'] } },
        data:
          what === 'approve'
            ? goesLive(now)
            : { status: 'REJECTED', rejectReason: reason, approvedLook: null, liveUntil: null, confirmedAt: null, negotiating: false, heldAt: null, heldReason: null },
        select: { id: true, ownerId: true, ...TITLE },
      });
      if (rows.length > 0) {
        told.push(...(await this.lookedAt(db, rows, what === 'approve' ? 'KEPT' : 'DOWN', now)).told);
        if (what === 'approve') await markLow(db, [...new Set(rows.map((r) => r.ownerId))], now);
        await writeAudit(
          db,
          rows.map((r) => ({
            actorUserId: admin.userId,
            actorRole: admin.role,
            action: what === 'approve' ? ('listing.approve' as const) : ('listing.reject' as const),
            // The owner is who it is about; the property stands in the details.
            entityType: 'user',
            entityId: r.ownerId,
            details: { listingId: r.id, property: titleOf(r), ...(reason ? { reason } : {}) },
          })),
        );
      }
      return { changed: rows, told };
    });
    this.answer(told);
    for (const owner of new Set(changed.map((r) => r.ownerId))) this.live.tell(owner, 'listings');
    if (changed.length > 0) this.live.tell(admin.userId, 'approvals');
    return { done: changed.length, skipped: ids.length - changed.length };
  }

  /** One property: decided meanwhile = said so. */
  async decideOne(admin: AuthMember, id: string, what: Decision, reason: string | null): Promise<void> {
    if ((await this.decide(admin, [id], what, reason)).done === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
  }

  /** Members said that something is wrong with it: looked at, it stays up. */
  async reportsDone(admin: AuthMember, id: string): Promise<void> {
    const told = await this.database.run(withTests(admin), async (db) => {
      await this.oneByOne(db, [id]);
      const row = await db.listing.findFirst({ where: { id, ...THERE }, select: { id: true, ownerId: true, ...TITLE } });
      if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      const looked = await this.lookedAt(db, [row], 'KEPT', new Date());
      if (looked.count === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      await aanganLog(db, admin, 'listing.reports_done', row.ownerId, row, null);
      return looked.told;
    });
    this.answer(told);
    this.live.tell(admin.userId, 'approvals');
  }

  /** The page "Complaints" decides about the same reports: the two go one after the other, so nobody is told twice. */
  private async oneByOne(db: Db, ids: string[]): Promise<void> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('complaint'), hashtext(r.id::text)) FROM (SELECT id FROM listing_reports WHERE listing_id = ANY (${ids}::uuid[]) AND outcome IS NULL ORDER BY id) r`;
  }

  /** The open reports of these properties are answered (taken down, or it stays), and who reported hears it (owner, 30/12/2026). A complaint has the id of its report. */
  private async lookedAt(db: Db, rows: ({ id: string } & Parameters<typeof titleOf>[0])[], outcome: 'DOWN' | 'KEPT', now: Date): Promise<{ count: number; told: Told[] }> {
    const reports = await db.listingReport.findMany({ where: { listingId: { in: rows.map((r) => r.id) }, ...OPEN_REPORTS }, orderBy: { id: 'asc' }, select: { id: true, listingId: true } });
    const told: Told[] = [];
    for (const { id, listingId } of reports) {
      const row = rows.find((r) => r.id === listingId);
      const [got] = await db.$queryRaw<{ ticket: string; number: number; member: string }[]>`SELECT ticket::text, number, member::text
        FROM app_complaint_tell(${id}::uuid, false, ${timeId()}::uuid, ${timeId()}::uuid, ${outcome === 'DOWN' ? 'REPORT_DOWN' : 'REPORT_NONE'}, ${row ? titleOf(row) : null}, NULL)`;
      if (got) told.push({ userId: got.member, ticket: { id: got.ticket, number: got.number } });
    }
    if (reports.length === 0) return { count: 0, told };
    const { count } = await db.listingReport.updateMany({ where: { id: { in: reports.map((r) => r.id) }, ...OPEN_REPORTS }, data: { outcome, doneAt: now } });
    return { count, told };
  }

  /** In the app at once, and by email, like an answer from the page "Complaints". */
  private answer(told: Told[]): void {
    for (const { userId, ticket } of told) {
      this.news.toMember(userId);
      void this.news.mail(userId, ticket, null, true);
    }
  }

  /** "Listing ka owner badalna" (P1 Members): with its files, to another open customer account. */
  async giveTo(admin: AuthMember, id: string, memberId: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const { from, others } = await this.database.run(actorOf(admin), async (db) => {
      const row = await db.listing.findFirst({ where: { id, ...THERE }, select: { ownerId: true, ...TITLE, owner: { select: { fullName: true } } } });
      if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      const to = await db.user.findFirst({ where: { id: memberId, role: 'CUSTOMER', status: 'ACTIVE' }, select: { fullName: true } });
      if (!to || memberId === row.ownerId) throw refuse('LISTING_OWNER_WRONG', HttpStatus.CONFLICT);
      const { count } = await db.listing.updateMany({ where: { id, ownerId: row.ownerId, deletedAt: null }, data: { ownerId: memberId } });
      if (count === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      await db.listingFile.updateMany({ where: { listingId: id }, data: { ownerId: memberId } });
      // Who asked the owner now asks the new one; his own enquiry about it, if he had one, stays as it was. Who asked its broker stays with him.
      await db.enquiry.updateMany({ where: { listingId: id, toId: row.ownerId, fromId: { not: memberId } }, data: { toId: memberId } });
      // What the owner before agreed with a broker does not bind the new one (Phase 3.9).
      const others = await closeAgreements(db, [id], 'OWNER_CHANGED');
      await writeAudit(db, {
        actorUserId: admin.userId,
        actorRole: admin.role,
        action: 'listing.owner',
        entityType: 'user',
        entityId: memberId,
        details: { listingId: id, property: titleOf(row), from: row.owner.fullName, to: to.fullName, reason },
      });
      return { from: row.ownerId, others };
    });
    for (const who of [from, memberId]) this.live.tell(who, 'listings');
    for (const who of others) this.live.tell(who, 'agreements');
  }

  /**
   * "Delete" by Super Admin (P1 Master Control; Phase 10.7): off everywhere at once, its agreements end, who reported it hears it. For 30 days he can
   * bring it back; its owner cannot.
   */
  async takeAway(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const now = new Date();
    const { owner, others, told } = await this.database.run(withTests(admin), async (db) => {
      await this.oneByOne(db, [id]);
      const row = await db.listing.findFirst({ where: { id, status: { not: 'DRAFT' }, ...THERE }, select: { id: true, ownerId: true, ...TITLE } });
      if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      const { count } = await db.listing.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: now, takenAwayAt: now, undoUntil: null } });
      if (count === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      const others = await closeAgreements(db, [id], 'PROPERTY_REMOVED');
      const { told } = await this.lookedAt(db, [row], 'DOWN', now);
      await aanganLog(db, admin, 'listing.take_away', row.ownerId, row, reason);
      return { owner: row.ownerId, others, told };
    });
    this.answer(told);
    this.changed(admin, owner);
    for (const who of others) this.live.tell(who, 'agreements');
  }

  /** As it was, while the 30 days run. What was agreed about it does not come back. */
  async bringBack(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const owner = await this.database.run(withTests(admin), async (db) => {
      const row = await this.taken(db, id);
      if (!row.takenAwayAt || row.takenAwayAt <= backSince()) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      await db.listing.updateMany({ where: { id, takenAwayAt: row.takenAwayAt }, data: { deletedAt: null, takenAwayAt: null } });
      await aanganLog(db, admin, 'listing.bring_back', row.ownerId, row, reason);
      return row.ownerId;
    });
    this.changed(admin, owner);
  }

  /** For good, once the 30 days are over: the address, the words and the photos go. The agreements about it stay on record. */
  async forget(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(withTests(admin), async (db) => {
      const row = await this.taken(db, id);
      if (!row.takenAwayAt || row.takenAwayAt > backSince()) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      await db.listing.updateMany({ where: { id, takenAwayAt: row.takenAwayAt }, data: { takenAwayAt: null, addressEncrypted: null, surveyEncrypted: null, description: null, lat: null, lng: null } });
      await db.listingFile.updateMany({ where: { listingId: id, deletedAt: null }, data: { deletedAt: new Date() } });
      await aanganLog(db, admin, 'listing.forget', row.ownerId, row, reason);
    });
    this.live.tell(admin.userId, 'approvals');
  }

  private async taken(db: Db, id: string) {
    const row = await db.listing.findFirst({ where: { id, takenAwayAt: { not: null }, owner: { status: { not: 'CLOSED' } } }, select: { id: true, ownerId: true, takenAwayAt: true, ...TITLE } });
    if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  private changed(admin: AuthMember, owner: string): void {
    this.live.tell(owner, 'listings');
    this.live.tell(admin.userId, 'approvals');
  }

  /** "Empty the test properties": out of every list, like one that its owner deleted; their files leave the storage. */
  async emptyTests(admin: AuthMember): Promise<number> {
    await this.twoFactor.requireFresh(admin);
    const gone = await this.database.run(withTests(admin), async (db) => {
      const rows = await db.listing.updateManyAndReturn({ where: { isTest: true, deletedAt: null }, data: { deletedAt: new Date() }, select: { id: true, ownerId: true } });
      await closeAgreements(db, rows.map((r) => r.id), 'PROPERTY_REMOVED');
      // The projects of the test builders too (Phase 6.2).
      const projects = await db.project.updateManyAndReturn({ where: { isTest: true, deletedAt: null }, data: { deletedAt: new Date() }, select: { id: true, company: { select: { ownerId: true } } } });
      await closeProjects(db, projects.map((p) => p.id));
      if (rows.length > 0) await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'test.empty', entityType: 'listing', details: { properties: rows.length } });
      for (const builder of new Set(projects.map((p) => p.company.ownerId))) this.live.tell(builder, 'projects');
      return rows;
    });
    await this.files.removeOf(withTests(admin), { listingId: { in: gone.map((r) => r.id) } });
    await emptyTestPlans(this.database, await this.tests.accounts());
    for (const owner of new Set(gone.map((r) => r.ownerId))) this.live.tell(owner, 'listings');
    return gone.length;
  }

  private line(by: AuthMember, row: Prisma.ListingGetPayload<{ include: typeof LINE & typeof OWNER & typeof REPORTS }>, now: Date): AdminListingLine {
    return { ...listingLine(this.config.hashSecret, row, now), reports: row._count.reports, owner: shown(by, { ...row.owner, role: row.owner.role as MemberRole }) };
  }
}
