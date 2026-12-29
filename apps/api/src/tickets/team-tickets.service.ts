import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { SUPPORT, type TicketCategory, type TicketPriority, type TicketState } from '@aangan/validation';
import { maskEmail } from '../account/account.service.js';
import { teamNames } from '../account/deciders.js';
import { fullPhone, maskPhone } from '../account/phone-change.service.js';
import { actorOf, MEMBER_ROLES, type MemberRole } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, keyedHash } from '../common/crypto.js';
import { normalizeEmail } from '../common/email.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { FileSize } from '../files/file-links.js';
import type { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import type { TicketWord } from './my-tickets.service.js';
import { type OpenedFile, TicketFilesService } from './ticket-files.service.js';
import { openContact, openTicket, ticketFile } from './ticket-shapes.js';

/** FREE = nobody has it yet, MINE, ALL = every open one, DONE = solved and closed. */
export const TICKET_VIEWS = ['FREE', 'MINE', 'ALL', 'DONE'] as const;
export type TicketView = (typeof TICKET_VIEWS)[number];
const RUNNING: TicketState[] = ['NEW', 'OPEN', 'WAITING'];
const DAY_MS = 86_400_000;
const PREVIEW = 160;

export interface TicketFilter {
  view: TicketView;
  category?: TicketCategory;
  urgent?: boolean;
  late?: boolean;
}
interface TicketMember {
  id: string;
  name: string;
  role: MemberRole;
  city: string | null;
}
interface TicketBase {
  id: string;
  number: number;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketState;
  source: string;
  /** Null: from somebody without an account. */
  member: TicketMember | null;
  /** The name he gave. */
  contact: string | null;
  at: string;
  /** The last word of the member. */
  askedAt: string;
  /** The first answer by then; null = answered. */
  dueAt: string | null;
}
export interface TeamTicketLine extends TicketBase {
  words: string;
  /** Who has it. */
  assigned: string | null;
}
interface TeamTicketWord extends TicketWord {
  /** Only the team reads it. */
  internal: boolean;
  /** Who of the team; null = the member, or the server itself. */
  by: string | null;
}
export interface TeamTicketFull extends TicketBase {
  assigned: { id: string; name: string } | null;
  /** Short for staff ("Show number" gives it in full), in full for Super Admin. */
  phone: string | null;
  email: string | null;
  /** The account behind it is closed: nothing reaches him any more. */
  gone: boolean;
  /** What the app sent along by itself (P7). */
  screen: string | null;
  listing: { id: string; live: boolean } | null;
  errorCode: string | null;
  device: string | null;
  appVersion: string | null;
  stars: number | null;
  /** Waits for him or is solved: closes by itself then. */
  closesAt: string | null;
  /** So many other tickets of the same member. */
  others: number;
  list: TeamTicketWord[];
  /** He may give it to anybody of the team. */
  lead: boolean;
}
export interface TicketNumbers {
  free: number;
  mine: number;
  all: number;
  urgent: number;
  late: number;
  /** He sees also the tickets of the others. */
  seesAll: boolean;
}
export interface TicketPerson {
  id: string;
  name: string;
  /** Key of a role of the PDF, else the name Super Admin gave; null = Super Admin. */
  role: string | null;
  waiting: number;
}
export interface ReadyReplyView {
  id: string;
  category: TicketCategory | null;
  name: Record<'en' | 'hi' | 'gu', string>;
  words: Record<'en' | 'hi' | 'gu', string>;
}

const WHO = { select: { id: true, fullName: true, role: true, city: true } } as const;
type Head = Prisma.TicketGetPayload<{ include: { user: typeof WHO } }>;

/** The inbox of support (P7 "Support tickets"; Phase 9.3): reading. What somebody may see is decided by the database: his own and the free ones, or all. */
@Injectable()
export class TeamTicketsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly files: TicketFilesService,
  ) {}

  list(by: AuthMember, filter: TicketFilter, page: ListQuery): Promise<ListPage<TeamTicketLine>> {
    const now = new Date();
    const where: Prisma.TicketWhereInput = {
      status: { in: filter.view === 'DONE' ? ['SOLVED', 'CLOSED'] : RUNNING },
      ...(filter.view === 'FREE' && { assignedTo: null }),
      ...(filter.view === 'MINE' && { assignedTo: by.userId }),
      ...(filter.category && { category: filter.category }),
      ...(filter.urgent && { priority: 'URGENT' }),
      ...(filter.late && { answeredAt: null, dueAt: { lt: now } }),
    };
    return this.database.run(actorOf(by), async (db) => {
      const found = await readListPage(
        by.role,
        page,
        // Who waits longest stands on top; of the finished ones the newest.
        filter.view === 'DONE' ? 'desc' : 'asc',
        ({ where: from, ...rest }) => db.ticket.findMany({ where: { AND: [where, from] }, ...rest, include: { user: WHO, messages: { where: { internal: false, wordsEncrypted: { not: null } }, orderBy: { id: 'desc' }, take: 1, select: { wordsEncrypted: true } } } }),
        () => db.ticket.count({ where }),
      );
      const names = await teamNames(db, found.items.map((t) => t.assignedTo));
      return { ...found, items: found.items.map((t) => ({ ...this.head(t), words: (this.open(t.messages[0]?.wordsEncrypted ?? null) ?? '').slice(0, PREVIEW), assigned: names.get(t.assignedTo) ?? null })) };
    });
  }

  numbers(by: AuthMember): Promise<TicketNumbers> {
    return this.database.run(actorOf(by), async (db) => {
      const [row] = await db.$queryRaw<TicketNumbers[]>`
        SELECT count(*) FILTER (WHERE assigned_to IS NULL)::int AS free,
          count(*) FILTER (WHERE assigned_to = ${by.userId}::uuid)::int AS mine,
          count(*)::int AS "all",
          count(*) FILTER (WHERE priority = 'URGENT')::int AS urgent,
          count(*) FILTER (WHERE answered_at IS NULL AND due_at < now())::int AS late,
          (${by.role} = 'SUPER_ADMIN' OR COALESCE(app_ticket_scope(), '') = 'ALL') AS "seesAll"
        FROM tickets WHERE status IN ('NEW', 'OPEN', 'WAITING')`;
      return row!;
    });
  }

  async one(by: AuthMember, id: string): Promise<TeamTicketFull> {
    const full = await this.database.run(actorOf(by), async (db) => {
      const row = await db.ticket.findUnique({
        where: { id },
        include: { user: { select: { ...WHO.select, email: true, status: true, phoneEncrypted: true } }, messages: { orderBy: { id: 'asc' }, include: { files: { orderBy: { id: 'asc' } } } } },
      });
      if (!row) throw refuse('TICKET_GONE', HttpStatus.NOT_FOUND);
      const names = await teamNames(db, [row.assignedTo, ...row.messages.filter((m) => m.side === 'STAFF').map((m) => m.fromId)]);
      const others = row.userId ? await db.ticket.count({ where: { userId: row.userId, id: { not: id } } }) : 0;
      const contact = openContact(this.config.hashSecret, row.contactEncrypted);
      const phone = row.user?.phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', row.user.phoneEncrypted) : (contact?.phone ?? null);
      const email = row.user?.email ?? contact?.email ?? null;
      const staff = by.role === 'STAFF';
      return {
        ...this.head(row),
        assigned: row.assignedTo ? { id: row.assignedTo, name: names.get(row.assignedTo) ?? '' } : null,
        phone: phone && (staff ? maskPhone(phone) : fullPhone(phone)),
        email: email && (staff ? maskEmail(email) : email),
        gone: row.user?.status === 'CLOSED',
        screen: row.screen,
        errorCode: row.errorCode,
        device: row.device,
        appVersion: row.appVersion,
        stars: row.stars,
        closesAt: row.waitsSince && (row.status === 'WAITING' || row.status === 'SOLVED') ? new Date(row.waitsSince.getTime() + SUPPORT.closeDays * DAY_MS).toISOString() : null,
        others,
        list: row.messages.map((m) => ({
          id: m.id,
          mine: m.fromId === by.userId,
          internal: m.internal,
          by: m.side === 'STAFF' ? (names.get(m.fromId) ?? null) : null,
          words: this.open(m.wordsEncrypted),
          event: m.event,
          detail: m.detail,
          files: m.files.map((f) => ticketFile(`tickets/${id}`, f)),
          at: m.createdAt.toISOString(),
        })),
        lead: by.role === 'SUPER_ADMIN' || by.rights.includes('tickets.lead'),
        listingId: row.listingId,
      };
    });
    const { listingId, ...ticket } = full;
    // Only whether everybody sees its page; the property itself is opened with the rights for properties.
    const listing = listingId && (await this.database.run({ kind: 'system', reason: 'property of a ticket' }, (db) => db.listing.findFirst({ where: { id: listingId, deletedAt: null }, select: { id: true, status: true } })));
    return { ...ticket, listing: listing ? { id: listing.id, live: listing.status === 'LIVE' } : null };
  }

  /** Who may have a ticket. */
  people(by: AuthMember): Promise<TicketPerson[]> {
    return this.database.run(actorOf(by), (db) => this.peopleIn(db));
  }
  peopleIn(db: Db): Promise<TicketPerson[]> {
    return db.$queryRaw<TicketPerson[]>`SELECT id::text, name, COALESCE(role_key, role_name) AS role, waiting FROM app_ticket_people() ORDER BY waiting, name, id`;
  }

  async replies(by: AuthMember): Promise<ReadyReplyView[]> {
    const rows = await this.database.run(actorOf(by), (db) => db.readyReply.findMany({ where: { shown: true }, orderBy: [{ category: 'asc' }, { position: 'asc' }, { id: 'asc' }] }));
    return rows.map((r) => ({ id: r.id, category: r.category as TicketCategory | null, name: { en: r.nameEn, hi: r.nameHi, gu: r.nameGu }, words: { en: r.wordsEn, hi: r.wordsHi, gu: r.wordsGu } }));
  }

  /** The member who calls, by his full number or email. */
  person(by: AuthMember, of: { phone?: string; email?: string }): Promise<TicketMember | null> {
    return this.database.run(actorOf(by), (db) => this.find(db, of));
  }

  async find(db: Db, { phone, email }: { phone?: string; email?: string }): Promise<TicketMember | null> {
    if (!phone && !email) return null;
    const row = await db.user.findFirst({
      where: { role: { in: [...MEMBER_ROLES] }, status: { not: 'CLOSED' }, ...(phone ? { phoneHash: keyedHash(this.config.hashSecret, 'phone', `+91${phone}`) } : { emailNormalized: normalizeEmail(email ?? '') }) },
      ...WHO,
    });
    return row && this.member(row);
  }

  async openFile(by: AuthMember, id: string, fileId: string, size: FileSize): Promise<OpenedFile> {
    const row = await this.database.run(actorOf(by), (db) => db.ticketFile.findFirst({ where: { id: fileId, ticketId: id }, select: { id: true, kind: true } }));
    if (!row) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
    return this.files.open(row, size);
  }

  private open(sealed: string | null): string | null {
    return openTicket(this.config.hashSecret, sealed);
  }

  private member({ id, fullName, role, city }: NonNullable<Head['user']>): TicketMember {
    return { id, name: fullName, role: role as MemberRole, city };
  }

  private head(t: Head): TicketBase {
    return {
      id: t.id,
      number: t.number,
      category: t.category as TicketCategory,
      priority: t.priority as TicketPriority,
      status: t.status as TicketState,
      source: t.source,
      member: t.user && this.member(t.user),
      contact: openContact(this.config.hashSecret, t.contactEncrypted)?.name ?? null,
      at: t.createdAt.toISOString(),
      askedAt: t.askedAt.toISOString(),
      dueAt: t.answeredAt ? null : t.dueAt.toISOString(),
    };
  }
}
