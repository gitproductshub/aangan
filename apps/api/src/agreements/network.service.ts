import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type ListingPurpose, NETWORK_GLIMPSE, type NetworkAccess } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { stateOf, upWhere } from '../listings/listing-life.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { listingLine, MY_LINE } from '../listings/listing-view.js';
import { MyListingsService, ownerLog, ownListing } from '../listings/my-listings.service.js';
import { PUBLIC_LINE, type PublicLine, publicLine } from '../listings/open-view.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { PropertySearch } from '../search/property-search.js';
import { closeAsked, settleAgreements } from './agreement-close.js';
import { AgreementRulesService } from './agreement-rules.service.js';
import { answerUntil, SHARES, validUntil } from './agreement-state.js';
import { glimpse, type Terms } from './agreement-view.js';
import { fits, MOST_A_DAY, oneAtATime, said, type Ticks } from './agreements.service.js';
import { type MyNetworkLine, type NetworkGlimpse, type NetworkLine, type Offer, offerView, placesLeft, takenOf } from './network-view.js';

/** What a broker looks for in the network. */
export interface NetworkFilter {
  purpose?: ListingPurpose;
  q?: string;
}
/** The two doors of a property (V3-3): the website, and the Broker Network. */
export interface Doors {
  website: boolean;
  offer: Offer | null;
}
const HAS: string[] = ['PENDING', 'COUNTER', 'ACTIVE'];
const OVER: string[] = ['REJECTED', 'ENDED'];

/**
 * The Broker Network (V3-9, V3-11, V4-2, V4-8; Phase 5.7). Who puts a property in stays its broker and fixes the terms beforehand; another broker who is
 * interested says yes to exactly these, and gets it by an agreement (AgreementsService does the rest). Before that he sees what everybody may see.
 */
@Injectable()
export class NetworkService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly search: PropertySearch,
    private readonly live: LiveEvents,
    private readonly rules: AgreementRulesService,
    private readonly listings: MyListingsService,
  ) {}

  async list(member: AuthMember, filter: NetworkFilter, page: ListQuery): Promise<ListPage<NetworkLine>> {
    wholeNetwork(member);
    return this.database.run(marketOf(member), async (db) => {
      const found = await this.search.find(db, member.role, { ...filter, network: true }, page, new Date());
      return { ...found, items: await this.lines(db, member, found.items.map((r) => r.id)) };
    });
  }

  async one(member: AuthMember, listingId: string): Promise<NetworkLine> {
    wholeNetwork(member);
    return this.database.run(marketOf(member), async (db) => {
      const row = await db.listing.findFirst({ where: { id: listingId, ...upWhere(new Date()) }, select: { id: true } });
      const [line] = row ? await this.lines(db, member, [row.id]) : [];
      if (!line) throw refuse('NETWORK_CHANGED', HttpStatus.NOT_FOUND);
      return line;
    });
  }

  /** Of a demo: the number and a few of them. What is left out here never reaches the phone. */
  async glimpse(member: AuthMember): Promise<NetworkGlimpse> {
    mayAdd(member);
    const now = new Date();
    return this.database.run(marketOf(member), async (db) => {
      const filter = { network: true } as const;
      const ids = await this.search.first(db, filter, NETWORK_GLIMPSE, now);
      const total = (await this.search.count(db, [{ id: 'all', filter }], now)).get('all') ?? 0;
      const rows = await this.public(db, ids);
      return { total, items: ids.flatMap((id) => rows.get(id) ?? []) };
    });
  }

  /** The member's own ones, also those that Aangan still checks. */
  async mine(member: AuthMember, page: ListQuery): Promise<ListPage<MyNetworkLine>> {
    mayAdd(member);
    const now = new Date();
    const where = { ownerId: member.userId, endedAt: null, listing: { deletedAt: null } } satisfies Prisma.NetworkOfferWhereInput;
    return this.database.run(actorOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.networkOffer.findMany({ where: { AND: [where, from] }, ...rest, include: { listing: { include: MY_LINE } } }), () => db.networkOffer.count({ where }));
      const ids = found.items.map((o) => o.id);
      const taken = await takenOf(db, ids);
      const asks = await db.agreement.groupBy({ by: ['offerId'], where: { offerId: { in: ids }, status: 'PENDING', answerBy: { gt: now } }, _count: true });
      return { ...found, items: found.items.map((o) => ({ ...offerView(o, taken), listing: listingLine(this.config.hashSecret, o.listing, now), asks: asks.find((a) => a.offerId === o.id)?._count ?? 0 })) };
    });
  }

  async doors(member: AuthMember, listingId: string): Promise<Doors> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      const { offWebsite } = await ownListing(db, member, listingId);
      const offer = await db.networkOffer.findFirst({ where: { listingId, endedAt: null } });
      return { website: !offWebsite, offer: offer && offerView(offer, await takenOf(db, [offer.id])) };
    });
  }

  /** In: the commission is fixed now, once for everybody. It may wait there for Aangan's check. */
  async put(member: AuthMember, listingId: string, { terms, access, website, ticks }: { terms: Terms; access: NetworkAccess; website: boolean; ticks: Ticks }): Promise<{ id: string }> {
    mayAdd(member);
    const { line } = await this.rules.forNew('NETWORK');
    const now = new Date();
    return this.database.run(actorOf(member), async (db) => {
      await oneAtATime(db, listingId);
      let listing = await ownListing(db, member, listingId);
      fits('NETWORK', terms, listing.purpose);
      if (member.house && listing.status === 'DRAFT') listing = await this.listings.publish(db, member, listing, website);
      if (!['WAITING', 'LIVE'].includes(stateOf(listing, now))) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      if ((await db.networkOffer.count({ where: { listingId, endedAt: null } })) > 0) throw refuse('NETWORK_CHANGED', HttpStatus.CONFLICT);
      const { feeKind, fee, days, words } = terms;
      const made = await db.networkOffer.create({ data: { listingId, ownerId: member.userId, feeKind, fee, days, words, access, ...said(ticks, line, now) }, select: { id: true } });
      if (listing.offWebsite === website) await db.listing.update({ where: { id: listingId }, data: { offWebsite: !website } });
      await ownerLog(db, member, 'listing.network', listingId, { on: true, access, feeKind, fee, website });
      return made;
    });
  }

  async access(member: AuthMember, listingId: string, access: NetworkAccess): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      await oneAtATime(db, listingId);
      const { count } = await db.networkOffer.updateMany({ where: { listingId, ownerId: member.userId, endedAt: null }, data: { access } });
      if (count === 0) throw refuse('NETWORK_CHANGED', HttpStatus.CONFLICT);
      await ownerLog(db, member, 'listing.network', listingId, { on: true, access });
    });
  }

  /** Out again: who only asked hears that it is over; who has it by agreement keeps it until that ends. */
  async takeOut(member: AuthMember, listingId: string): Promise<void> {
    mayAdd(member);
    const others = await this.database.run(actorOf(member), async (db) => {
      await oneAtATime(db, listingId);
      const [offer] = await db.networkOffer.updateManyAndReturn({ where: { listingId, ownerId: member.userId, endedAt: null }, data: { endedAt: new Date() }, select: { id: true } });
      if (!offer) throw refuse('NETWORK_CHANGED', HttpStatus.CONFLICT);
      await ownerLog(db, member, 'listing.network', listingId, { on: false });
      return closeAsked(db, { offerId: offer.id });
    });
    for (const who of others) this.live.tell(who, 'agreements');
  }

  /** On the website, or not: a tap, whenever he likes (P4 Private). What Aangan approved stays approved. */
  async website(member: AuthMember, listingId: string, on: boolean): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const listing = await ownListing(db, member, listingId);
      if (listing.offWebsite === !on) return;
      await db.listing.update({ where: { id: listingId }, data: { offWebsite: !on } });
      await ownerLog(db, member, 'listing.website', listingId, { on });
    });
  }

  /** "I am interested" (V4-2): yes to the terms that stand there. Then its broker says yes, or he said it beforehand and it is shared at once. */
  async interested(member: AuthMember, listingId: string, offerId: string, ticks: Ticks): Promise<{ id: string; active: boolean }> {
    wholeNetwork(member);
    const rules = await this.rules.forNew('NETWORK');
    const now = new Date();
    const { to, ...made } = await this.database.run(marketOf(member), async (db) => {
      await oneAtATime(db, listingId);
      const offer = await db.networkOffer.findFirst({ where: { id: offerId, listingId, endedAt: null } });
      const row = await db.listing.findFirst({ where: { id: listingId, ...upWhere(now) }, select: PUBLIC_LINE });
      if (!offer || !row) throw refuse('NETWORK_CHANGED', HttpStatus.CONFLICT);
      if (offer.ownerId === member.userId) throw refuse('NETWORK_CHANGED', HttpStatus.CONFLICT);
      await settleAgreements(db, { listingId }, now);
      if ((await db.agreement.count({ where: { listingId, toId: member.userId, kind: { in: SHARES }, status: { in: HAS } } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      if ((await db.agreement.count({ where: { toId: member.userId, kind: 'NETWORK', createdAt: { gte: today(now) } } })) >= MOST_A_DAY) throw refuse('AGREEMENT_DAY_FULL', HttpStatus.CONFLICT);
      if ((await placesLeft(db, offerId)) === 0) throw refuse('NETWORK_FULL', HttpStatus.CONFLICT);
      const before = (await db.agreement.count({ where: { offerId, toId: member.userId, status: { in: OVER } } })) > 0;
      const { id } = await db.agreement.create({ data: { kind: 'NETWORK', listingId, offerId, fromId: offer.ownerId, toId: member.userId, turnId: offer.ownerId, answerBy: answerUntil(now, rules.days) }, select: { id: true } });
      const { feeKind, fee, days, words } = offer;
      const property = glimpse(publicLine(this.config.hashSecret, row));
      await db.agreementVersion.create({ data: { agreementId: id, no: 1, byId: member.userId, feeKind, fee, days, words, exclusive: false, property: { ...property } as unknown as Prisma.InputJsonObject } });
      await db.agreementEvent.create({ data: { agreementId: id, no: 1, byId: member.userId, what: 'SENT', at: now, ...said(ticks, rules.line, now) } });
      // Its broker ended it with him, or said no: this time he has to say yes himself.
      const active = offer.access !== 'ASK' && !before;
      if (active) {
        await db.agreementEvent.create({ data: { agreementId: id, no: 1, byId: null, what: 'ACCEPTED', at: now, termsAt: offer.termsAt, moneyAt: offer.moneyAt, line: offer.line } });
        await db.agreement.update({ where: { id }, data: { status: 'ACTIVE', agreedNo: 1, acceptedAt: now, validUntil: validUntil(now, days), turnId: null, answerBy: null } });
      }
      return { id, active, to: offer.ownerId };
    });
    this.live.tell(to, 'agreements');
    return made;
  }

  /** The properties of these ids, in this order: always the same few questions, however many they are. */
  private async lines(db: Db, member: AuthMember, ids: string[]): Promise<NetworkLine[]> {
    if (ids.length === 0) return [];
    const now = new Date();
    const properties = await this.public(db, ids);
    const offers = await db.networkOffer.findMany({ where: { listingId: { in: ids }, endedAt: null } });
    const names = await this.names(offers.map((o) => o.ownerId));
    const taken = await takenOf(db, offers.map((o) => o.id));
    const his = await db.agreement.findMany({ where: { listingId: { in: ids }, toId: member.userId, kind: { in: SHARES }, OR: [{ status: { in: ['PENDING', 'COUNTER'] }, answerBy: { gt: now } }, { status: 'ACTIVE', validUntil: { gt: now } }] }, select: { id: true, listingId: true, status: true } });
    const before = await db.agreement.findMany({ where: { offerId: { in: offers.map((o) => o.id) }, toId: member.userId, status: { in: OVER } }, select: { offerId: true } });
    return ids.flatMap((id) => {
      const [property, offer, agreement] = [properties.get(id), offers.find((o) => o.listingId === id), his.find((a) => a.listingId === id)];
      if (!property || !offer) return [];
      const access = before.some((a) => a.offerId === offer.id) ? { access: 'ASK' as const } : {};
      return [{ ...offerView(offer, taken), ...access, property, from: names.get(offer.ownerId) ?? '', mine: offer.ownerId === member.userId, agreement: agreement ? { id: agreement.id, active: agreement.status === 'ACTIVE' } : null }];
    });
  }

  private async public(db: Db, ids: string[]): Promise<Map<string, PublicLine>> {
    const rows = await db.listing.findMany({ where: { id: { in: ids } }, select: PUBLIC_LINE });
    return new Map(rows.map((row) => [row.id, publicLine(this.config.hashSecret, row)]));
  }

  /** Only the names: a broker reads no account of another member. */
  private async names(ids: string[]): Promise<Map<string, string>> {
    const rows = await this.database.run({ kind: 'system', reason: 'names in the broker network' }, (db) => db.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } }));
    return new Map(rows.map((u) => [u.id, u.fullName]));
  }
}

/** Everything of the network is for brokers whose account is active; a demo sees the glimpse (V3-11). */
export function wholeNetwork(member: AuthMember): void {
  mayAdd(member);
  // Aangan puts its own in; it does not look for those of the brokers (V4 point 9).
  if (member.status !== 'ACTIVE' || member.house) throw refuse('NETWORK_DEMO', HttpStatus.FORBIDDEN);
}
