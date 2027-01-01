import { BadRequestException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { actorOf } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { fileLink } from '../files/file-links.js';
import { upWhere } from '../listings/listing-life.js';
import { TITLE, titleOf } from '../listings/listing-log.js';
import { refuse } from '../listings/listing-refusal.js';
import { dayOf, lastMoment, nowWhere } from './featured-now.js';
import { LINE, type ListingLine, listingLine } from '../listings/listing-view.js';
import { PROJECT_LINE, projectLine, type ProjectLine } from '../projects/project-view.js';
import { TicketWorkService } from '../tickets/ticket-work.service.js';
import { openTicket } from '../tickets/ticket-shapes.js';

interface Owner {
  id: string;
  fullName: string;
  role: string;
  /** Of a project. */
  company: string | null;
}
/** One property, one project, or one member (Phase 11.9: a broker, the shop of a vendor); the others are null. */
interface Spot {
  id: string;
  listing: ListingLine | null;
  project: ProjectLine | null;
  person: { of: 'SHOP' | 'BROKER'; name: string; city: string | null; photo: string | null } | null;
  owner: Owner;
  /** Visitors can see it now: not sold, not hidden, not on its way to a new check. */
  open: boolean;
}
export interface FeaturedSpot extends Spot {
  /** The last day it stands there, or the day it was over. */
  until: string;
  since: string;
  /** The member paid for it; `checked` = the money is still looked at, then it stands there for 24 hours. */
  paid: boolean;
  checked: boolean;
}
/** What support handed on (Phase 9.8): the member asked for it. */
export interface FeaturedAsked extends Spot {
  ticket: number;
  at: string;
  /** What support wrote about it. */
  words: string | null;
  /** It stands there already. */
  there: boolean;
}
export interface FeaturedNumbers {
  now: number;
  asked: number;
  over: number;
}
type FeaturedOf = { listingId: string } | { projectId: string };

const OWNER = { select: { id: true, fullName: true, role: true } } as const satisfies Prisma.UserDefaultArgs;
const LISTING = { include: { ...LINE, owner: OWNER } } as const satisfies Prisma.ListingDefaultArgs;
const PROJECT = { include: { ...PROJECT_LINE, company: { select: { name: true, owner: OWNER } } } } as const satisfies Prisma.ProjectDefaultArgs;
const PERSON = { select: { ...OWNER.select, city: true, status: true, brokerProfile: { select: { photoId: true } }, vendorShop: { select: { name: true, photoId: true } } } } as const satisfies Prisma.UserDefaultArgs;
const SPOT = { listing: LISTING, project: PROJECT, user: PERSON } as const satisfies Prisma.FeaturedSpotInclude;
type AnyListing = Prisma.ListingGetPayload<typeof LISTING>;
type AnyPerson = Prisma.UserGetPayload<typeof PERSON>;
type AnyProject = Prisma.ProjectGetPayload<typeof PROJECT>;

const overWhere = (now = new Date()) => ({ OR: [{ endedAt: { not: null } }, { until: { lte: now } }] }) as const satisfies Prisma.FeaturedSpotWhereInput;
const ASKED = { escalatedTo: 'ADMIN', isTest: false, listingId: { not: null }, status: { notIn: ['SOLVED', 'CLOSED'] }, messages: { some: { event: 'FEATURED' } } } as const satisfies Prisma.TicketWhereInput;

/** Super Admin > Featured (P1 "Featured / premium listing"; Phase 10.13): what stands first on the start page, and who stands first among the brokers and shops. He gives a place, or the member pays for it (Phase 11.9). */
@Injectable()
export class FeaturedService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly tickets: TicketWorkService,
  ) {}

  numbers(admin: AuthMember): Promise<FeaturedNumbers> {
    return this.database.run(actorOf(admin), async (db) => ({ now: await db.featuredSpot.count({ where: nowWhere() }), asked: await db.ticket.count({ where: ASKED }), over: await db.featuredSpot.count({ where: overWhere() }) }));
  }

  spots(admin: AuthMember, tab: 'now' | 'over', page: ListQuery): Promise<ListPage<FeaturedSpot>> {
    const where = tab === 'now' ? nowWhere() : overWhere();
    return this.database.run(actorOf(admin), async (db) => {
      const found = await readListPage(admin.role, page, 'desc', ({ where: from, ...rest }) => db.featuredSpot.findMany({ where: { AND: [where, from] }, ...rest, include: SPOT }), () => db.featuredSpot.count({ where }));
      return { ...found, items: found.items.flatMap((s) => (s.listing || s.project || s.user ? [{ ...this.spot(s.id, s.listing, s.project, s.user), paid: s.paid || s.pendingId !== null, checked: s.pendingId !== null, until: (s.endedAt && s.endedAt < s.until ? s.endedAt : s.until).toISOString(), since: s.createdAt.toISOString() }] : [])) };
    });
  }

  /** The first one first. */
  asked(admin: AuthMember, page: ListQuery): Promise<ListPage<FeaturedAsked>> {
    return this.database.run(actorOf(admin), async (db) => {
      const found = await readListPage(
        admin.role,
        page,
        'asc',
        ({ where: from, ...rest }) => db.ticket.findMany({ where: { AND: [ASKED, from] }, ...rest, select: { id: true, number: true, createdAt: true, listing: { include: { ...LISTING.include, featured: { where: nowWhere(), select: { id: true } } } }, messages: { where: { wordsEncrypted: { not: null } }, orderBy: { id: 'asc' }, take: 1, select: { wordsEncrypted: true } } } }),
        () => db.ticket.count({ where: ASKED }),
      );
      return { ...found, items: found.items.flatMap((t) => (t.listing ? [{ ...this.spot(t.id, t.listing, null), ticket: t.number, at: t.createdAt.toISOString(), words: openTicket(this.config.hashSecret, t.messages[0]?.wordsEncrypted ?? null), there: t.listing.featured.length > 0 }] : [])) };
    });
  }

  /** From now on, until the end of the last day. */
  async add(admin: AuthMember, { listingId, projectId }: { listingId?: string; projectId?: string }, days: number, reason: string): Promise<{ id: string }> {
    await this.twoFactor.requireFresh(admin);
    const of = listingId && !projectId ? { listingId } : projectId && !listingId ? { projectId } : null;
    if (!of) throw new BadRequestException();
    return this.database.run(actorOf(admin), (db) => this.place(db, admin, of, days, { reason }));
  }

  /** "Yes" to what support handed on: it stands there, and the member reads the answer in his ticket. */
  async yes(admin: AuthMember, ticketId: string, days: number, answer: string): Promise<{ id: string }> {
    await this.twoFactor.requireFresh(admin);
    const made = await this.database.run(actorOf(admin), async (db) => {
      const ticket = await this.ask(db, ticketId);
      const there = await db.featuredSpot.findFirst({ where: { listingId: ticket.listingId, ...nowWhere() }, select: { id: true } });
      if (!there) return this.place(db, admin, { listingId: ticket.listingId }, days, { reason: answer, ticket: ticket.number });
      // It stands there already: these are its days from now on.
      await this.again(db, admin, there.id, days, { reason: answer, ticket: ticket.number });
      return there;
    });
    await this.tickets.answer(admin, ticketId, answer, 'SOLVED');
    return made;
  }

  async no(admin: AuthMember, ticketId: string, answer: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      const ticket = await this.ask(db, ticketId);
      await this.log(db, admin, 'featured.refuse', ticket.listingId, { of: 'LISTING', name: ticket.name, reason: answer, ticket: ticket.number });
    });
    await this.tickets.answer(admin, ticketId, answer, 'SOLVED');
  }

  /** So many days from today, whatever stood there before. */
  async change(admin: AuthMember, id: string, days: number, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), (db) => this.again(db, admin, id, days, { reason }));
  }

  async end(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      const spot = await this.held(db, id);
      await db.featuredSpot.update({ where: { id }, data: { endedAt: new Date(), pendingId: null, keptUntil: null } });
      await this.log(db, admin, 'featured.end', spot.what, { of: spot.of, name: spot.name, reason });
    });
  }

  private async again(db: Db, admin: AuthMember, id: string, days: number, about: { reason: string; ticket?: number }): Promise<void> {
    const spot = await this.held(db, id);
    const until = lastMoment(days);
    await db.featuredSpot.update({ where: { id }, data: { until, pendingId: null, keptUntil: null } });
    await this.log(db, admin, 'featured.change', spot.what, { of: spot.of, name: spot.name, from: dayOf(spot.until), to: dayOf(until), ...about });
  }

  private async place(db: Db, admin: AuthMember, of: FeaturedOf, days: number, about: { reason: string; ticket?: number }): Promise<{ id: string }> {
    const now = new Date();
    const what = 'listingId' in of ? of.listingId : of.projectId;
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('featured'), hashtext(${what}))`;
    let name: string;
    if ('listingId' in of) {
      const row = await db.listing.findFirst({ where: { id: what, isTest: false, offWebsite: false, ...upWhere(now) }, select: TITLE });
      if (!row) throw refuse('FEATURED_CLOSED', HttpStatus.CONFLICT);
      name = titleOf(row);
    } else {
      const row = await db.project.findFirst({ where: { id: what, isTest: false, status: 'LIVE', deletedAt: null }, select: { name: true } });
      if (!row) throw refuse('FEATURED_CLOSED', HttpStatus.CONFLICT);
      name = row.name ?? '';
    }
    if ((await db.featuredSpot.count({ where: { ...of, ...nowWhere(now) } })) > 0) throw refuse('FEATURED_THERE', HttpStatus.CONFLICT);
    // The one before, whose days are over, makes room for the new one.
    await db.featuredSpot.updateMany({ where: { ...of, endedAt: null }, data: { endedAt: now } });
    const until = lastMoment(days, now.getTime());
    const { id } = await db.featuredSpot.create({ data: { ...of, until }, select: { id: true } });
    await this.log(db, admin, 'featured.add', what, { of: 'listingId' in of ? 'LISTING' : 'PROJECT', name, to: dayOf(until), ...about });
    return { id };
  }

  /** What support handed on, as long as nobody decided. */
  private async ask(db: Db, id: string) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ticket'), hashtext(${id}))`;
    const row = await db.ticket.findFirst({ where: { AND: [ASKED, { id }] }, select: { number: true, listingId: true, listing: { select: TITLE } } });
    if (!row?.listingId || !row.listing) throw refuse('TICKET_CHANGED', HttpStatus.CONFLICT);
    return { number: row.number, listingId: row.listingId, name: titleOf(row.listing) };
  }

  private async held(db: Db, id: string) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('featured'), hashtext(${id}))`;
    const row = await db.featuredSpot.findFirst({ where: { AND: [nowWhere(), { id }] }, select: { until: true, listingId: true, projectId: true, userId: true, listing: { select: TITLE }, project: { select: { name: true } }, user: { select: { role: true, fullName: true } } } });
    const what = row?.listingId ?? row?.projectId ?? row?.userId;
    if (!row || !what) throw new NotFoundException();
    return { until: row.until, what, of: row.listing ? ('LISTING' as const) : row.project ? ('PROJECT' as const) : row.user?.role === 'VENDOR' ? ('SHOP' as const) : ('BROKER' as const), name: row.listing ? titleOf(row.listing) : (row.project?.name ?? row.user?.fullName ?? '') };
  }

  private spot(id: string, listing: AnyListing | null, project: AnyProject | null, user: AnyPerson | null = null): Spot {
    const line = listing && listingLine(this.config.hashSecret, listing, new Date());
    const owner = listing?.owner ?? project?.company.owner ?? user;
    const photo = user?.vendorShop?.photoId ?? user?.brokerProfile?.photoId;
    return {
      id,
      listing: line,
      project: project && projectLine(this.config.hashSecret, project),
      person: user && { of: user.role === 'VENDOR' ? 'SHOP' : 'BROKER', name: user.vendorShop?.name ?? user.fullName, city: user.city, photo: photo ? fileLink(this.config.hashSecret, photo, 'small') : null },
      owner: { id: owner?.id ?? '', fullName: owner?.fullName ?? '', role: owner?.role ?? '', company: project?.company.name ?? null },
      open: listing ? line?.status === 'LIVE' && !listing.offWebsite && !listing.ownerAway && !listing.deletedAt : project ? project.status === 'LIVE' && !project.deletedAt : user?.status === 'ACTIVE',
    };
  }

  private log(db: Db, admin: AuthMember, action: AuditAction, entityId: string, details: Prisma.InputJsonObject): Promise<void> {
    return writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action, entityType: 'featured', entityId, details });
  }
}
