import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { AgreementKindName, ComplaintKind, DownloadKind, ReportReason, TicketCategory, TicketPriority, TicketState } from '@aangan/validation';
import { fullPhone } from '../account/phone-change.service.js';
import { type AgreementState, agreementState } from '../agreements/agreement-state.js';
import { numberText } from '../agreements/agreement-view.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { decryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { type ListingState, stateOf } from '../listings/listing-life.js';
import { refuse } from '../listings/listing-refusal.js';
import { openContact } from '../tickets/ticket-shapes.js';
import { auditActions } from './audit-facts.js';
import { AuditLogService, type AuditRow } from './audit-log.service.js';
import { A_MEMBER, actorOf, type MemberRole, type MemberState, withTests } from './members.service.js';

export interface DownloadChoice {
  what: DownloadKind;
  /** Both days belong to it, India time. */
  from: string;
  to: string;
  /** Only of `members`. */
  role?: MemberRole;
}
interface Names {
  en: string;
  hi: string | null;
  gu: string | null;
}
interface Who {
  name: string;
  role: AccountRole;
  phone: string | null;
}
/** One property, project or shop, in a line of another list. */
interface Thing {
  type: Names | null;
  area: Names | null;
  name: string | null;
}
/** The lines of a file, by what is in it. The screen writes the words in its own language. */
export interface DownloadRows {
  members: { name: string; role: MemberRole; city: string | null; phone: string | null; email: string; state: MemberState; at: string; demoEndsAt: string | null }[];
  listings: { type: Names | null; purpose: string; bhk: number | null; size: number | null; unit: string | null; area: Names | null; city: Names | null; price: number | null; state: ListingState; owner: Who; at: string; liveUntil: string | null }[];
  projects: { name: string | null; company: string | null; owner: Who; area: Names | null; city: Names | null; state: string; at: string; approvedAt: string | null }[];
  leads: { about: 'listing' | 'project' | 'shop'; thing: Thing; from: Who; to: Who; state: string; visitAt: string | null; at: string }[];
  agreements: { number: string; kind: AgreementKindName; thing: Thing; from: string; to: string; state: AgreementState; at: string; acceptedAt: string | null; validUntil: string | null }[];
  tickets: { number: number; name: string | null; phone: string | null; category: TicketCategory; priority: TicketPriority; state: TicketState; at: string; answeredAt: string | null; closedAt: string | null; stars: number | null }[];
  complaints: { kind: ComplaintKind; reason: ReportReason | null; from: string | null; about: string | null; outcome: string | null; at: string; doneAt: string | null }[];
  changes: Pick<AuditRow, 'at' | 'action' | 'by' | 'on' | 'reason' | 'facts'>[];
}
export interface DownloadCount {
  count: number;
  /** One file holds so many lines. */
  most: number;
}

/** More at once is never needed for work, and takes long on a phone (V5-24: "everything at once" can be downloaded nowhere). */
const MOST = 5000;
const DAY_MS = 86_400_000;
const NAMES = { select: { nameEn: true, nameHi: true, nameGu: true } } as const;
const WHO = { select: { fullName: true, role: true, phoneEncrypted: true } } as const;
const THING = { listing: { select: { type: NAMES, area: NAMES, areaText: true } }, project: { select: { name: true, area: NAMES, areaText: true } } } as const;
type NamesRow = { nameEn: string; nameHi: string | null; nameGu: string | null } | null;
type ThingRow = { type?: NamesRow; name?: string | null; area?: NamesRow; areaText?: string | null } | null;
const names = (e: NamesRow | undefined, typed?: string | null): Names | null => (e ? { en: e.nameEn, hi: e.nameHi, gu: e.nameGu } : typed ? { en: typed, hi: null, gu: null } : null);
const thing = (t: ThingRow): Thing => ({ type: names(t?.type), area: names(t?.area, t?.areaText), name: t?.name ?? null });
const iso = (at: Date | null): string | null => at?.toISOString() ?? null;

/**
 * Super Admin > Settings > "Download data" (P1 "Data export (Excel / PDF)"; Phase 10.14): one kind of record of a stretch of time, for a file that his browser makes.
 * With the authenticator code, a reason and a line in the change log. Never in it: the diary of a broker, papers, codes, sealed words, test accounts.
 */
@Injectable()
export class DownloadService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly audit: AuditLogService,
  ) {}

  /** How many lines the file would have. */
  count(admin: AuthMember, choice: DownloadChoice): Promise<DownloadCount> {
    return this.database.run(actorOf(admin), async (db) => ({ count: await this.many(db, choice), most: MOST }));
  }

  async rows(admin: AuthMember, choice: DownloadChoice, reason: string): Promise<{ rows: DownloadRows[DownloadKind] }> {
    await this.twoFactor.requireFresh(admin);
    // The names of test accounts stand in the change log, as on its own page.
    return this.database.run(choice.what === 'changes' ? withTests(admin) : actorOf(admin), async (db) => {
      const count = await this.many(db, choice);
      if (count === 0) throw refuse('DOWNLOAD_EMPTY', HttpStatus.CONFLICT);
      if (count > MOST) throw refuse('DOWNLOAD_TOO_MANY', HttpStatus.CONFLICT);
      const rows = await this.read(db, choice);
      const { what, from, to, role } = choice;
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'data.download', entityType: 'download', details: { what, start: from, end: to, count: rows.length, ...(role && { role }), reason } });
      return { rows };
    });
  }

  private many(db: Db, choice: DownloadChoice): Promise<number> {
    const at = period(choice);
    switch (choice.what) {
      case 'members':
        return db.user.count({ where: this.members(choice) });
      case 'listings':
        return db.listing.count({ where: { ...LISTINGS, createdAt: at } });
      case 'projects':
        return db.project.count({ where: { ...PROJECTS, createdAt: at } });
      case 'leads':
        return db.enquiry.count({ where: { createdAt: at } });
      case 'agreements':
        return db.agreement.count({ where: { createdAt: at } });
      case 'tickets':
        return db.ticket.count({ where: { mergedIntoId: null, createdAt: at } });
      case 'complaints':
        return db.complaint.count({ where: { createdAt: at } });
      case 'changes':
        return db.auditLog.count({ where: { action: { in: auditActions() }, createdAt: at } });
    }
  }

  private async read(db: Db, choice: DownloadChoice): Promise<DownloadRows[DownloadKind]> {
    const now = new Date();
    const at = period(choice);
    const page = { orderBy: { id: 'desc' }, take: MOST } as const;
    switch (choice.what) {
      case 'members': {
        const rows = await db.user.findMany({ ...page, where: this.members(choice), select: { fullName: true, role: true, city: true, phoneEncrypted: true, email: true, status: true, createdAt: true, demoEndsAt: true } });
        return rows.map((u) => {
          const over = u.status === 'DEMO' && u.demoEndsAt !== null && u.demoEndsAt <= now;
          return { name: u.fullName, role: u.role as MemberRole, city: u.city, phone: this.phone(u.phoneEncrypted), email: u.email, state: (over ? 'DEMO_EXPIRED' : u.status) as MemberState, at: u.createdAt.toISOString(), demoEndsAt: iso(u.demoEndsAt) };
        }) satisfies DownloadRows['members'];
      }
      case 'listings': {
        const rows = await db.listing.findMany({ ...page, where: { ...LISTINGS, createdAt: at }, include: { type: NAMES, area: NAMES, city: NAMES, owner: WHO } });
        return rows.map((l) => ({
          type: names(l.type),
          purpose: l.purpose,
          bhk: l.bhk,
          size: l.size === null ? null : Number(l.size),
          unit: l.unit,
          area: names(l.area, l.areaText),
          city: names(l.city),
          price: l.price === null ? null : Number(l.price),
          state: stateOf(l, now),
          owner: this.who(l.owner),
          at: l.createdAt.toISOString(),
          liveUntil: iso(l.liveUntil),
        })) satisfies DownloadRows['listings'];
      }
      case 'projects': {
        const rows = await db.project.findMany({ ...page, where: { ...PROJECTS, createdAt: at }, select: { name: true, status: true, areaText: true, createdAt: true, approvedAt: true, area: NAMES, city: NAMES, company: { select: { name: true, owner: WHO } } } });
        return rows.map((p) => ({ name: p.name, company: p.company.name, owner: this.who(p.company.owner), area: names(p.area, p.areaText), city: names(p.city), state: p.status, at: p.createdAt.toISOString(), approvedAt: iso(p.approvedAt) })) satisfies DownloadRows['projects'];
      }
      case 'leads': {
        const rows = await db.enquiry.findMany({ ...page, where: { createdAt: at }, select: { status: true, visitAt: true, visitState: true, createdAt: true, from: WHO, to: WHO, ...THING, shop: { select: { name: true } } } });
        return rows.map((e) => ({
          about: e.listing ? ('listing' as const) : e.project ? ('project' as const) : ('shop' as const),
          thing: thing(e.listing ?? e.project ?? e.shop),
          from: this.who(e.from),
          to: this.who(e.to),
          state: e.status,
          visitAt: e.visitState === 'AGREED' ? iso(e.visitAt) : null,
          at: e.createdAt.toISOString(),
        })) satisfies DownloadRows['leads'];
      }
      case 'agreements': {
        const rows = await db.agreement.findMany({ ...page, where: { createdAt: at }, include: THING });
        return rows.map((a) => ({ number: numberText(a.number), kind: a.kind as AgreementKindName, thing: thing(a.listing ?? a.project), from: a.fromName, to: a.toName, state: agreementState(a, now), at: a.createdAt.toISOString(), acceptedAt: iso(a.acceptedAt), validUntil: iso(a.validUntil) })) satisfies DownloadRows['agreements'];
      }
      case 'tickets': {
        const rows = await db.ticket.findMany({ ...page, where: { mergedIntoId: null, createdAt: at }, include: { user: WHO } });
        return rows.map((t) => {
          const contact = t.user ? null : openContact(this.config.hashSecret, t.contactEncrypted);
          return {
            number: t.number,
            name: t.user?.fullName ?? contact?.name ?? null,
            phone: t.user ? this.phone(t.user.phoneEncrypted) : (contact?.phone ?? null),
            category: t.category as TicketCategory,
            priority: t.priority as TicketPriority,
            state: t.status as TicketState,
            at: t.createdAt.toISOString(),
            answeredAt: iso(t.answeredAt),
            closedAt: iso(t.closedAt),
            stars: t.stars,
          };
        }) satisfies DownloadRows['tickets'];
      }
      case 'complaints': {
        const person = { select: { fullName: true } } as const;
        const rows = await db.complaint.findMany({ ...page, where: { createdAt: at }, select: { kind: true, reason: true, outcome: true, createdAt: true, doneAt: true, from: person, about: person } });
        return rows.map((c) => ({ kind: c.kind as ComplaintKind, reason: c.reason as ReportReason | null, from: c.from?.fullName ?? null, about: c.about?.fullName ?? null, outcome: c.outcome, at: c.createdAt.toISOString(), doneAt: iso(c.doneAt) })) satisfies DownloadRows['complaints'];
      }
      case 'changes':
        return (await this.audit.between(db, at, MOST)).map(({ at: when, action, by, on, reason, facts }) => ({ at: when, action, by, on, reason, facts })) satisfies DownloadRows['changes'];
    }
  }

  private readonly members = (choice: DownloadChoice) => ({ ...A_MEMBER, ...(choice.role && { role: choice.role }), createdAt: period(choice) });

  private phone(sealed: string | null): string | null {
    const phone = sealed && decryptText(this.config.hashSecret, 'phone', sealed);
    return phone ? fullPhone(phone) : null;
  }

  private who(u: { fullName: string; role: AccountRole; phoneEncrypted: string | null }): Who {
    return { name: u.fullName, role: u.role, phone: this.phone(u.phoneEncrypted) };
  }
}

/** As in the lists of Super Admin: a draft belongs to its member. */
const LISTINGS = { status: { not: 'DRAFT' }, deletedAt: null } as const;
const PROJECTS = { status: { not: 'DRAFT' }, deletedAt: null } as const;
const start = (day: string) => new Date(`${day}T00:00:00+05:30`);
const period = ({ from, to }: DownloadChoice) => ({ gte: start(from), lt: new Date(start(to).getTime() + DAY_MS) });
