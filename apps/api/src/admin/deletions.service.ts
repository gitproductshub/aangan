import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { websiteOrigin } from '../auth/lock-link.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { TITLE, titleOf } from '../listings/listing-log.js';
import { LiveEvents } from '../live/live-events.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { actorOf, BACK_DAYS, backSince, CLOSED, type ClosedBy, closedView, DAY_MS, MEMBER_ROLES, memberEntry, type MemberRole, refuse } from './members.service.js';

/** back = can be opened again; over = the 30 days are over, nothing happens by itself. */
export const DELETION_TABS = ['back', 'over'] as const;
export type DeletionTab = (typeof DELETION_TABS)[number];
interface Person {
  id: string;
  fullName: string;
  role: MemberRole;
  city: string | null;
  email: string;
}
export interface ClosedAccount extends Person {
  closedAt: string;
  until: string;
  by: ClosedBy;
}
export interface DataAsk {
  id: string;
  at: string;
  member: Person;
}
export interface TakenListing {
  id: string;
  title: string;
  owner: Person;
  at: string;
  until: string;
  over: boolean;
}
export interface DeletionNumbers {
  back: number;
  over: number;
  data: number;
  listings: number;
}

const PERSON = { id: true, fullName: true, role: true, city: true, email: true } as const satisfies Prisma.UserSelect;
const person = (u: Prisma.UserGetPayload<{ select: typeof PERSON }>): Person => ({ id: u.id, fullName: u.fullName, role: u.role as MemberRole, city: u.city, email: u.email });
const DATA: Prisma.AccountRequestWhereInput = { kind: 'DATA_EXPORT', status: 'OPEN', user: { role: { in: [...MEMBER_ROLES] }, status: { not: 'CLOSED' } } };
const TAKEN: Prisma.ListingWhereInput = { takenAwayAt: { not: null } };

/** Super Admin > Deleted accounts and data (V3-2, P1 Master Control; Phase 10.7): who is closed, who asked for a copy of the data, which properties he took away. */
@Injectable()
export class DeletionsService {
  private readonly logger = new Logger(DeletionsService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly messaging: MessagingService,
    private readonly live: LiveEvents,
  ) {}

  numbers(admin: AuthMember): Promise<DeletionNumbers> {
    return this.database.run(actorOf(admin), async (db) => ({
      back: await db.user.count({ where: closed('back') }),
      over: await db.user.count({ where: closed('over') }),
      data: await db.accountRequest.count({ where: DATA }),
      listings: await db.listing.count({ where: TAKEN }),
    }));
  }

  accounts(admin: AuthMember, tab: DeletionTab, query: ListQuery): Promise<ListPage<ClosedAccount>> {
    const where = closed(tab);
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(admin.role, query, 'desc', ({ where: from, ...rest }) => db.user.findMany({ where: { AND: [where, from] }, ...rest, select: { ...PERSON, ...CLOSED } }), () => db.user.count({ where }));
      return {
        ...page,
        items: page.items.flatMap((u) => {
          const over = closedView(u);
          return over ? [{ ...person(u), closedAt: over.at, until: over.until, by: over.by }] : [];
        }),
      };
    });
  }

  /** Who asked for a copy of his data, the first one first. */
  dataAsks(admin: AuthMember, query: ListQuery): Promise<ListPage<DataAsk>> {
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(admin.role, query, 'asc', ({ where: from, ...rest }) => db.accountRequest.findMany({ where: { AND: [DATA, from] }, ...rest, select: { id: true, createdAt: true, user: { select: PERSON } } }), () => db.accountRequest.count({ where: DATA }));
      return { ...page, items: page.items.map((r) => ({ id: r.id, at: r.createdAt.toISOString(), member: person(r.user) })) };
    });
  }

  listings(admin: AuthMember, query: ListQuery): Promise<ListPage<TakenListing>> {
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(admin.role, query, 'desc', ({ where: from, ...rest }) => db.listing.findMany({ where: { AND: [TAKEN, from] }, ...rest, select: { id: true, takenAwayAt: true, ...TITLE, owner: { select: PERSON } } }), () => db.listing.count({ where: TAKEN }));
      return {
        ...page,
        items: page.items.map((l) => {
          const at = l.takenAwayAt ?? new Date();
          return { id: l.id, title: titleOf(l), owner: person(l.owner), at: at.toISOString(), until: new Date(at.getTime() + BACK_DAYS * DAY_MS).toISOString(), over: at <= backSince() };
        }),
      };
    });
  }

  /** "Make ready": from now the member can download it himself for some days. Nobody at Aangan opens it, and the email carries none of it. */
  async dataReady(admin: AuthMember, id: string): Promise<{ mailed: boolean }> {
    await this.twoFactor.requireFresh(admin);
    const member = await this.database.run(actorOf(admin), async (db) => {
      const ask = await db.accountRequest.findFirst({ where: { id, ...DATA }, select: { user: { select: PERSON } } });
      const { count } = ask ? await db.accountRequest.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'DONE', outcome: 'READY', handledAt: new Date(), handledBy: admin.userId } }) : { count: 0 };
      if (!ask || count === 0) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, memberEntry(admin, 'member.data_ready', ask.user.id, {}));
      return ask.user;
    });
    this.live.tell(member.id, 'account');
    this.live.tell(admin.userId, 'approvals');
    try {
      await this.messaging.sendDataReady(member.email, `${websiteOrigin(this.config)}/app/account`);
      return { mailed: true };
    } catch {
      this.logger.warn('The email about a copy of the data could not be sent');
      return { mailed: false };
    }
  }
}

const closed = (tab: DeletionTab): Prisma.UserWhereInput => ({ role: { in: [...MEMBER_ROLES] }, status: 'CLOSED', forgottenAt: null, closedAt: tab === 'back' ? { gt: backSince() } : { lte: backSince() } });
