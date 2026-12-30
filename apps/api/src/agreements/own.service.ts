import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { NetworkAccess } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { AuthError } from '../auth/auth.errors.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { waitingOf } from '../enquiries/waiting.js';
import type { Prisma } from '../generated/prisma/client.js';
import { stateOf, stateWhere } from '../listings/listing-life.js';
import { refuse } from '../listings/listing-refusal.js';
import { type ListingLine, listingLine, MY_LINE } from '../listings/listing-view.js';
import { MyListingsService, ownListing } from '../listings/my-listings.service.js';
import { LiveEvents } from '../live/live-events.js';
import { closeAgreements } from './agreement-close.js';
import { running, SHARES, tabWhere } from './agreement-state.js';
import type { Terms } from './agreement-view.js';
import { AgreementsService, oneAtATime, type Ticks } from './agreements.service.js';
import { NetworkService } from './network.service.js';

/** Where Aangan's own properties stand. One that is on the website and in the network is in both lists. */
export const OWN_TABS = ['saved', 'website', 'network', 'broker', 'sold', 'over'] as const;
export type OwnTab = (typeof OWN_TABS)[number];
export type OwnNumbers = Record<OwnTab, number> & { enquiries: number; agreements: number };
export interface OwnLine extends ListingLine {
  /** In the Broker Network. */
  network: boolean;
  /** So many brokers have it by an agreement, and so many did not answer yet. */
  brokers: number;
  asked: number;
}
/** What was done, and what could not be done, with the reason. */
export interface OwnDone {
  done: number;
  left: { id: string; why: 'NOT_COMPLETE' | 'NOT_NOW' }[];
}

const asks = (now: Date) => ({ status: { in: ['PENDING', 'COUNTER'] }, answerBy: { gt: now } });
function where(tab: OwnTab, now: Date): Prisma.ListingWhereInput {
  const live = stateWhere('LIVE', now);
  switch (tab) {
    case 'saved':
      return { status: 'DRAFT' };
    case 'website':
      return { ...live, offWebsite: false };
    case 'network':
      return { ...live, offers: { some: { endedAt: null } } };
    case 'broker':
      return { ...live, agreements: { some: { kind: { in: SHARES }, OR: [asks(now), running(now)] } } };
    case 'sold':
      return { status: 'SOLD' };
    default:
      // Also what the team took down: it is put right and published again.
      return { OR: [stateWhere('EXPIRED', now), stateWhere('HIDDEN', now), stateWhere('HELD', now), { status: 'REJECTED' }] };
  }
}

/**
 * "Aangan's own properties" (V4 point 9; Phase 10.9): Super Admin works as the account of Aangan. What is up is what `MyListingsService` calls live, with
 * the same 60 days and the question every 15 days; the network and one broker go by the same agreements as everybody's. Here is only what is done with
 * several at a time. Each one stands for itself: what cannot be done is told, the others are done.
 */
@Injectable()
export class OwnService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly listings: MyListingsService,
    private readonly agreements: AgreementsService,
    private readonly network: NetworkService,
    private readonly live: LiveEvents,
  ) {}

  async list(member: AuthMember, input: ListQuery & { tab: OwnTab }): Promise<ListPage<OwnLine>> {
    ofAangan(member);
    const now = new Date();
    const mine = { AND: [{ ownerId: member.userId, deletedAt: null }, where(input.tab, now)] };
    return this.database.run(actorOf(member), async (db) => {
      const page = await readListPage(member.role, input, 'desc', ({ where: from, ...rest }) => db.listing.findMany({ where: { AND: [mine, from] }, ...rest, include: MY_LINE }), () => db.listing.count({ where: mine }));
      const ids = page.items.map((r) => r.id);
      const offers = new Set((await db.networkOffer.findMany({ where: { listingId: { in: ids }, endedAt: null }, select: { listingId: true } })).map((o) => o.listingId));
      const deals = await db.agreement.groupBy({ by: ['listingId', 'status'], where: { listingId: { in: ids }, OR: [asks(now), running(now)] }, _count: true });
      const of = (id: string, active: boolean) => deals.filter((d) => d.listingId === id && (d.status === 'ACTIVE') === active).reduce((n, d) => n + d._count, 0);
      return { ...page, items: page.items.map((row) => ({ ...listingLine(this.config.hashSecret, row, now), network: offers.has(row.id), brokers: of(row.id, true), asked: of(row.id, false) })) };
    });
  }

  async numbers(member: AuthMember): Promise<OwnNumbers> {
    ofAangan(member);
    const now = new Date();
    return this.database.run({ kind: 'member', userId: member.userId, role: member.role }, async (db) => {
      const count = (tab: OwnTab) => db.listing.count({ where: { AND: [{ ownerId: member.userId, deletedAt: null }, where(tab, now)] } });
      return {
        saved: await count('saved'),
        website: await count('website'),
        network: await count('network'),
        broker: await count('broker'),
        sold: await count('sold'),
        over: await count('over'),
        enquiries: (await waitingOf(db, member)).in,
        agreements: await db.agreement.count({ where: tabWhere('waiting', member.userId, now) }),
      };
    });
  }

  /** On the public website: out of "Saved", or one that only brokers saw until now. */
  publish(member: AuthMember, ids: string[]): Promise<OwnDone> {
    return this.each(member, ids, (id) =>
      this.database.run(actorOf(member), async (db) => {
        const row = await ownListing(db, member, id);
        if (row.status === 'DRAFT') await this.listings.publish(db, member, row, true);
        else if (row.offWebsite && stateOf(row, new Date()) === 'LIVE') await db.listing.update({ where: { id }, data: { offWebsite: false } });
        else throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      }),
    );
  }

  /** Into the Broker Network, with one commission for all of them. */
  async put(member: AuthMember, ids: string[], input: { terms: Terms; access: NetworkAccess; website: boolean; ticks: Ticks }): Promise<OwnDone> {
    return this.each(member, ids, async (id) => void (await this.network.put(member, id, input)));
  }

  /** To one broker: an agreement of its own for every property (V4 point 9). */
  async give(member: AuthMember, ids: string[], input: { pick: string; terms: Terms; ticks: Ticks }): Promise<OwnDone> {
    return this.each(member, ids, async (id) => void (await this.agreements.send(member, { listingId: id, ...input })));
  }

  /** Back to "Saved": off the website, out of the network, and every agreement about it is over. */
  unpublish(member: AuthMember, ids: string[]): Promise<OwnDone> {
    return this.each(member, ids, async (id) => {
      const others = await this.database.run(actorOf(member), async (db) => {
        await oneAtATime(db, id);
        await this.listings.unpublish(db, member, await ownListing(db, member, id));
        await db.networkOffer.updateMany({ where: { listingId: id, ownerId: member.userId, endedAt: null }, data: { endedAt: new Date() } });
        return closeAgreements(db, [id], 'UNPUBLISHED');
      });
      for (const who of others) this.live.tell(who, 'agreements');
    });
  }

  private async each(member: AuthMember, ids: string[], act: (id: string) => Promise<void>): Promise<OwnDone> {
    ofAangan(member);
    await this.database.run(actorOf(member), (db) => allThere(db, member, ids));
    const left: OwnDone['left'] = [];
    for (const id of ids) {
      try {
        await act(id);
      } catch (error) {
        if (!(error instanceof HttpException) || error.getStatus() === (HttpStatus.BAD_REQUEST as number)) throw error;
        const { code } = error.getResponse() as { code?: string };
        left.push({ id, why: code === 'LISTING_NOT_COMPLETE' ? 'NOT_COMPLETE' : 'NOT_NOW' });
      }
    }
    return { done: ids.length - left.length, left };
  }
}

function ofAangan(member: AuthMember): void {
  if (!member.house) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
}
/** Known before anything starts. */
async function allThere(db: Db, member: AuthMember, ids: string[]): Promise<void> {
  if ((await db.listing.count({ where: { id: { in: ids }, ownerId: member.userId, deletedAt: null } })) !== ids.length) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
}
