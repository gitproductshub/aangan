import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ListingPurpose, TalkResult, TicketCategory, TicketState } from '@aangan/validation';
import { maskEmail } from '../account/account.service.js';
import { teamNames } from '../account/deciders.js';
import { fullPhone, maskPhone } from '../account/phone-change.service.js';
import { actorOf, DAY_MS, MEMBER_ROLES, memberEntry, type MemberRole, type MemberView, refuse, ROW, type StateFilter, stateWhere, view, withTests } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import { accountView } from '../auth/account-state.js';
import type { AuthMember } from '../auth/auth.service.js';
import { HoldsService } from '../auth/holds.service.js';
import { decryptText, encryptText, timeId } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type ListingState, stateOf } from '../listings/listing-life.js';
import { type Names, names } from '../listings/listing-view.js';
import { OtpService } from '../otp/otp.service.js';
import { memberSearch } from '../search/member-search.js';
import { type CareHelp, helpFor } from './help.service.js';

export interface CareLine extends MemberView {
  /** Short for staff. */
  email: string;
  phone: string | null;
  /** His office, shop or company, as everybody sees it. */
  business: string | null;
}
interface CareListing {
  id: string;
  purpose: ListingPurpose;
  status: ListingState;
  type: Names | null;
  bhk: number | null;
  area: Names | null;
  city: Names | null;
  price: number | null;
}
interface CareEnquiry {
  id: string;
  /** The property, or the name of the project or shop. */
  listing: CareListing | null;
  name: string | null;
  status: string;
  at: string;
}
interface CareTicket {
  id: string;
  number: number;
  category: TicketCategory;
  status: TicketState;
  at: string;
}
export interface CareMember extends CareLine {
  kinds: string[];
  /** Somebody of a company's team: as what. */
  teamRole: string | null;
  /** The RERA number with the badge; the shop has it. */
  rera: string | null;
  shopChecked: boolean;
  demoTotalDays: number | null;
  demoEndsAt: string | null;
  twoFactorOn: boolean;
  devicesLoggedIn: number;
  lastSeenAt: string | null;
  mergedInto: { id: string; fullName: string } | null;
  listings: { total: number; items: CareListing[] };
  enquiries: { total: number; items: CareEnquiry[] };
  /** What this staff member may do for him; null = Super Admin, who has his own page. */
  help: CareHelp | null;
  /** Only those he may see; null = he works on no tickets. */
  tickets: { total: number; items: CareTicket[] } | null;
}
export const TALK_KINDS = ['NOTE', 'CALL', 'WHATSAPP'] as const;
export type TalkKind = (typeof TALK_KINDS)[number];
export interface TalkView {
  id: string;
  kind: TalkKind;
  result: TalkResult | null;
  words: string | null;
  /** A day, "2027-01-04". */
  againOn: string | null;
  by: string | null;
  at: string;
}
export interface NewTalk {
  kind: TalkKind;
  result?: TalkResult;
  words?: string;
  /** Call again in so many days. */
  again?: number;
}

const NEWEST = 5;
/** The key the words of a note or call are locked with. */
export const PURPOSE = 'member-talk';
const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
const INDIA_MS = 5.5 * 3_600_000;
const NAMES = { select: { nameEn: true, nameHi: true, nameGu: true } } as const;
const LISTING = {
  id: true, purpose: true, status: true, bhk: true, price: true, areaText: true, liveUntil: true, confirmedAt: true, heldAt: true,
  type: NAMES, area: NAMES, city: NAMES,
} as const satisfies Prisma.ListingSelect;
type ListingRow = Prisma.ListingGetPayload<{ select: typeof LISTING }>;
interface Facts {
  id: string;
  business: string | null;
  kinds: string[];
}

const listingOf = (row: ListingRow, now: Date): CareListing => ({
  id: row.id,
  purpose: row.purpose as ListingPurpose,
  status: stateOf(row, now),
  type: row.type && names(row.type),
  bhk: row.bhk,
  area: row.area ? names(row.area) : row.areaText ? { en: row.areaText, hi: null, gu: null } : null,
  city: row.city && names(row.city),
  price: row.price === null ? null : Number(row.price),
});

/**
 * Support about one member (P7 "Member"; Phase 9.5): search, the page of one (mostly to read), notes, and calls with their result. Runs as the staff
 * member himself: the database opens only what the right "See members" is about, never the private book of a broker.
 */
@Injectable()
export class CareService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly holds: HoldsService,
    private readonly otp: OtpService,
  ) {}

  async list(by: AuthMember, input: ListQuery & { role?: MemberRole; status?: StateFilter; q?: string }): Promise<ListPage<CareLine>> {
    await this.holds.openDue();
    const now = new Date();
    return this.database.run(actorOf(by), async (db) => {
      const where: Prisma.UserWhereInput = {
        forgottenAt: null,
        isHouse: false,
        role: input.role ?? { in: [...MEMBER_ROLES] },
        AND: [input.status ? stateWhere(input.status, now) : {}, input.q ? await this.search(db, by, input.q) : {}],
      };
      const page = await readListPage(
        by.role,
        input,
        'desc',
        ({ where: from, ...rest }) => db.user.findMany({ where: { AND: [where, from] }, ...rest, select: { ...ROW, phoneEncrypted: true } }),
        () => db.user.count({ where }),
      );
      const facts = await this.facts(db, page.items.map((r) => r.id));
      return { ...page, items: page.items.map((row) => this.line(by, row, facts.get(row.id), now)) };
    });
  }

  async one(by: AuthMember, id: string): Promise<CareMember> {
    await this.holds.openDue();
    const now = new Date();
    const { mail, help, ...page } = await this.database.run(actorOf(by), async (db) => {
      const row = await db.user.findFirst({
        where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } },
        select: { ...ROW, phoneEncrypted: true, twoFactorEnabledAt: true, googleSubjectHash: true, heldByStaff: true, mergedInto: { select: { id: true, fullName: true } } },
      });
      if (!row) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      const facts = (await this.facts(db, [id])).get(id);
      const badges = await db.$queryRaw<{ kind: string; number: string }[]>`SELECT kind, number FROM app_member_badges(${id}::uuid)`;
      const devices = await db.$queryRaw<{ open: boolean; lastSeenAt: Date }[]>`SELECT open, last_seen_at AS "lastSeenAt" FROM app_member_devices(${id}::uuid)`;
      // Also what Aangan is putting in for him just now (Phase 9.7).
      const sent: Prisma.ListingWhereInput = { ownerId: id, deletedAt: null, OR: [{ status: { not: 'DRAFT' } }, { byStaff: true }], offWebsite: false };
      const listings = await db.listing.findMany({ where: sent, orderBy: { id: 'desc' }, take: NEWEST, select: LISTING });
      const asked = await db.$queryRaw<{ id: string; listingId: string | null; name: string | null; status: string; at: Date; total: number }[]>`
        SELECT id::text, listing_id::text AS "listingId", name, status, created_at AS at, total FROM app_member_enquiries(${id}::uuid)`;
      const about = await db.listing.findMany({ where: { id: { in: asked.flatMap((e) => e.listingId ?? []) } }, select: LISTING });
      const mine = by.role === 'SUPER_ADMIN' || by.rights.includes('tickets.work');
      const ticket: Prisma.TicketWhereInput = { userId: id, mergedIntoId: null };
      const tickets = mine ? await db.ticket.findMany({ where: ticket, orderBy: { id: 'desc' }, take: NEWEST, select: { id: true, number: true, category: true, status: true, createdAt: true } }) : [];
      const state = accountView(row.status, row.demoEndsAt, row.demoStartedAt ?? row.createdAt, now);
      const seen = devices.map((d) => d.lastSeenAt.getTime());
      return {
        ...this.line(by, row, facts, now),
        mail: row.email,
        help: await helpFor(db, by, row),
        kinds: facts?.kinds ?? [],
        teamRole: badges.find((b) => b.kind === 'TEAM')?.number ?? null,
        rera: badges.find((b) => b.kind === 'RERA')?.number ?? null,
        shopChecked: badges.some((b) => b.kind === 'SHOP'),
        demoTotalDays: state.demo?.totalDays ?? null,
        demoEndsAt: row.demoEndsAt?.toISOString() ?? null,
        twoFactorOn: row.twoFactorEnabledAt !== null,
        devicesLoggedIn: devices.filter((d) => d.open).length,
        lastSeenAt: seen.length > 0 ? new Date(Math.max(...seen)).toISOString() : null,
        mergedInto: row.mergedInto,
        listings: { total: await db.listing.count({ where: sent }), items: listings.map((l) => listingOf(l, now)) },
        enquiries: {
          total: asked[0]?.total ?? 0,
          items: asked.map((e) => {
            const l = about.find((x) => x.id === e.listingId);
            return { id: e.id, listing: l ? listingOf(l, now) : null, name: e.name, status: e.status, at: e.at.toISOString() };
          }),
        },
        tickets: mine
          ? { total: await db.ticket.count({ where: ticket }), items: tickets.map((t) => ({ id: t.id, number: t.number, category: t.category as TicketCategory, status: t.status as TicketState, at: t.createdAt.toISOString() })) }
          : null,
      };
    });
    // Asked by itself: the codes are kept where only the login of the server gets to.
    return { ...page, help: help && { ...help, code: help.code && (await this.otp.standing(mail, 'LOGIN')) } };
  }

  /** "Show number": in full, and written down (rule 9 of Part 9). */
  phone(by: AuthMember, id: string): Promise<{ phone: string | null }> {
    return this.database.run(actorOf(by), async (db) => {
      const row = await db.user.findFirst({ where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } }, select: { phoneEncrypted: true } });
      if (!row) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      const phone = row.phoneEncrypted && decryptText(this.config.hashSecret, 'phone', row.phoneEncrypted);
      if (phone && by.role === 'STAFF') await writeAudit(db, memberEntry(by, 'member.phone_show', id, {}));
      return { phone: phone ? fullPhone(phone) : null };
    });
  }

  /** Notes and calls, the newest first. */
  talks(by: AuthMember, id: string, input: ListQuery): Promise<ListPage<TalkView>> {
    return this.database.run(withTests(by), async (db) => {
      const where: Prisma.MemberTalkWhereInput = { userId: id };
      const page = await readListPage(by.role, input, 'desc', ({ where: from, ...rest }) => db.memberTalk.findMany({ where: { AND: [where, from] }, ...rest }), () => db.memberTalk.count({ where }));
      const who = await teamNames(db, page.items.map((t) => t.byId));
      return {
        ...page,
        items: page.items.map((t) => ({
          id: t.id,
          kind: t.kind as TalkKind,
          result: t.result as TalkResult | null,
          words: t.wordsEncrypted && decryptText(this.config.hashSecret, PURPOSE, t.wordsEncrypted),
          againOn: t.againOn?.toISOString().slice(0, 10) ?? null,
          by: who.get(t.byId) ?? null,
          at: t.createdAt.toISOString(),
        })),
      };
    });
  }

  async write(by: AuthMember, id: string, talk: NewTalk): Promise<void> {
    await this.database.run(actorOf(by), async (db) => {
      const row = await db.user.findFirst({ where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] } }, select: { id: true } });
      if (!row) throw refuse('MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
      const note = talk.kind === 'NOTE';
      // The day in India, so many days from now.
      const day = new Date(Date.now() + INDIA_MS + (talk.again ?? 0) * DAY_MS).toISOString().slice(0, 10);
      await db.memberTalk.create({
        data: {
          id: timeId(),
          userId: id,
          byId: by.userId,
          kind: talk.kind,
          result: note ? null : talk.result,
          againOn: !note && talk.again ? new Date(day) : null,
          wordsEncrypted: talk.words ? encryptText(this.config.hashSecret, PURPOSE, talk.words) : null,
        },
        select: { id: true },
      });
      await writeAudit(db, memberEntry(by, note ? 'member.note' : 'member.call', id, note ? {} : { kind: talk.kind, result: talk.result ?? null }));
    });
  }

  /** Name or business, the whole phone or email, the number of a ticket, or the link of a property (P7). */
  private async search(db: Db, by: AuthMember, q: string): Promise<Prisma.UserWhereInput> {
    const property = UUID.exec(q)?.[0];
    if (property) return { OR: [{ id: property }, { listings: { some: { id: property, deletedAt: null, status: { not: 'DRAFT' }, offWebsite: false } } }] };
    const number = /^#?\s*(\d{1,9})$/.exec(q)?.[1];
    if (number) return by.role === 'SUPER_ADMIN' || by.rights.includes('tickets.work') ? { tickets: { some: { number: Number(number) } } } : { id: { in: [] } };
    const person = memberSearch(this.config.hashSecret, q, by.role === 'STAFF');
    if (q.includes('@') || /^[+\d\s-]+$/.test(q)) return person;
    const owners = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM app_business_owners(${q})`;
    return { OR: [person, { id: { in: owners.map((o) => o.id) } }] };
  }

  async facts(db: Db, ids: string[]): Promise<Map<string, Facts>> {
    if (ids.length === 0) return new Map();
    const rows = await db.$queryRaw<Facts[]>`SELECT id::text, business, kinds FROM app_member_facts(${ids}::uuid[])`;
    return new Map(rows.map((r) => [r.id, r]));
  }

  line(by: AuthMember, row: Prisma.UserGetPayload<{ select: typeof ROW }> & { phoneEncrypted: string | null }, facts: Facts | undefined, now: Date): CareLine {
    const phone = row.phoneEncrypted && decryptText(this.config.hashSecret, 'phone', row.phoneEncrypted);
    const staff = by.role === 'STAFF';
    return { ...view(row, now), email: staff ? maskEmail(row.email) : row.email, phone: phone ? (staff ? maskPhone(phone) : fullPhone(phone)) : null, business: facts?.business ?? null };
  }
}
