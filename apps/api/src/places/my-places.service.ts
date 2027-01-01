import type { Readable } from 'node:stream';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type BannerKind, type EventKind, type InThree, LIMITS, PAID_PLACES, type PaidPlace, PLACE_ROLES } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { PUBLIC_PROFILE } from '../broker/broker-cards.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { nowWhere } from '../featured/featured-now.js';
import { FileKeeper } from '../listings/file-keeper.service.js';
import { GoneFilesService, undoSince } from '../listings/gone-files.service.js';
import { STILL_THERE } from '../listings/listing-files.js';
import { upWhere } from '../listings/listing-life.js';
import { refuse } from '../listings/listing-refusal.js';
import { refusePayment } from '../payments/payment.errors.js';
import { publicShop } from '../vendor/shop-cards.js';
import { refuseWord, WordsService } from '../words/words.service.js';
import { type PlacePrice, PlacePricesService } from './place-prices.service.js';
import { type PlaceItem, placeOf } from './place-run.js';
import { paidBanners, propertyName, same, THING } from './place-things.js';

export interface BannerAsk {
  title: string;
  line: string | null;
  place: string | null;
  price: string | null;
  link: string;
}
export interface EventAsk {
  kind: EventKind;
  title: string;
  about: string;
  cityId: string | null;
  place: string | null;
  startsAt: string;
  endsAt: string;
  link: string | null;
}
export type AdOf = 'BANNER' | 'EVENT';
/** One of the places that his role can buy. */
export interface PlaceOffer extends Omit<PlacePrice, 'on'> {
  /** His own page is filled in, so there is something to show; only of a shop and a broker. */
  ready: boolean;
  /** Others have all of them now. */
  full: boolean;
}
/**
 * DRAFT = its photo is missing; ASKED = Aangan looks at it; NO = Aangan said no; PAY = yes, now it is paid; CHECK = the money is looked at; RUNS; OVER = its days, or
 * the event, are over.
 */
export type PlaceState = 'DRAFT' | 'ASKED' | 'NO' | 'PAY' | 'CHECK' | 'RUNS' | 'OVER';
export interface MyPlace {
  what: PaidPlace;
  /** null = his shop, or he himself. */
  ref: string | null;
  name: InThree;
  photo: string | null;
  state: PlaceState;
  until: string | null;
  /** The payment that is looked at. */
  bill: string | null;
  /** Of an ad. */
  reason: string | null;
  ad: BannerAsk | EventAsk | null;
}
export interface MyPlaces {
  /** In the demo the prices are shown, nothing can be bought (V3-11). */
  locked: boolean;
  offers: PlaceOffer[];
  mine: MyPlace[];
}
/** Where a tap on an ad can lead: his own page, or one of his properties and projects. */
export interface AdLink {
  link: string;
  of: 'PAGE' | 'PROPERTY' | 'PROJECT';
  name: InThree;
}

const SYSTEM: DbActor = { kind: 'system', reason: 'paid places of a member' };
const MOST_ADS = 10;
const MOST_SPOTS = 50;
const MOST_LINKS = 20;
const ADS_KIND = { CUSTOMER: 'OWNER', BROKER: 'BROKER', BUILDER: 'BUILDER', DEVELOPER: 'DEVELOPER', VENDOR: 'VENDOR' } as const satisfies Record<string, BannerKind>;
const PHOTO = { where: { ...STILL_THERE, kind: 'PHOTO' }, orderBy: { position: 'asc' }, take: 1, select: { id: true } } as const;

/** "Promote" in every member panel (P2, P4, P5, P6; Phase 11.9): what can be bought, what he has, and the ads he asks for. */
@Injectable()
export class MyPlacesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly prices: PlacePricesService,
    private readonly keeper: FileKeeper,
    private readonly gone: GoneFilesService,
    private readonly words: WordsService,
  ) {}

  async all(member: AuthMember): Promise<MyPlaces> {
    const { places } = await this.prices.all();
    const now = new Date();
    return this.database.run(SYSTEM, async (db) => {
      const his = PAID_PLACES.filter((what) => places[what].on && PLACE_ROLES[what].some((role) => role === member.role));
      const page = his.includes('SHOP') || his.includes('BROKER') ? await ownPage(db, member) : null;
      const full = his.includes('BANNER') && (await db.siteBanner.count({ where: { ...paidBanners(now), isTest: member.test !== null } })) >= LIMITS.paidBanners;
      return {
        locked: member.status !== 'ACTIVE',
        offers: his.map((what) => ({ what, price: places[what].price, days: places[what].days, ready: what === 'SHOP' || what === 'BROKER' ? page !== null : true, full: what === 'BANNER' && full })),
        mine: await this.mine(db, member.userId, now),
      };
    });
  }

  async links(member: AuthMember): Promise<AdLink[]> {
    return this.database.run(SYSTEM, async (db) => {
      const page = await ownPage(db, member);
      const owner = { ownerId: member.userId };
      const listings = await db.listing.findMany({ where: { ...owner, offWebsite: false, ...upWhere(new Date()) }, orderBy: { id: 'desc' }, take: MOST_LINKS, select: { id: true, ...THING } });
      const projects = await db.project.findMany({ where: { company: owner, status: 'LIVE', deletedAt: null }, orderBy: { id: 'desc' }, take: MOST_LINKS, select: { id: true, name: true } });
      return [
        ...(page ? [{ link: page.link, of: 'PAGE' as const, name: same(page.name) }] : []),
        ...projects.map((p) => ({ link: `/projects/${p.id}`, of: 'PROJECT' as const, name: same(p.name ?? '') })),
        ...listings.map(({ id, ...l }) => ({ link: `/property/${id}`, of: 'PROPERTY' as const, name: propertyName(l) })),
      ];
    });
  }

  private async mine(db: Db, userId: string, now: Date): Promise<MyPlace[]> {
    const small = (id: string | null | undefined) => (id ? fileLink(this.config.hashSecret, id, 'small') : null);
    const day = (at: Date | null) => at?.toISOString() ?? null;
    const waiting = await db.payment.findMany({ where: { userId, kind: { not: 'PLAN' }, state: { in: ['WAITING', 'EXPIRED'] } }, orderBy: { id: 'desc' }, take: MOST_SPOTS });
    const billOf = (ref: string) => waiting.find((b) => placeOf(b).ref === ref)?.id ?? null;
    const spots = await db.featuredSpot.findMany({
      where: { ...nowWhere(now), OR: [{ userId }, { listing: { is: { ownerId: userId, deletedAt: null } } }, { project: { is: { company: { ownerId: userId }, deletedAt: null } } }] },
      orderBy: { id: 'desc' },
      take: MOST_SPOTS,
      select: { until: true, pendingId: true, listingId: true, projectId: true, listing: { select: { ...THING, files: PHOTO } }, project: { select: { name: true, files: PHOTO } }, user: { select: { role: true, fullName: true, brokerProfile: { select: { photoId: true } }, vendorShop: { select: { name: true, photoId: true } } } } },
    });
    const featured = spots.map((s): MyPlace & { key: string } => {
      const of = s.listing
        ? { what: 'PROPERTY' as const, name: propertyName(s.listing), photo: s.listing.files[0]?.id }
        : s.project
          ? { what: 'PROJECT' as const, name: same(s.project.name ?? ''), photo: s.project.files[0]?.id }
          : s.user?.role === 'VENDOR'
            ? { what: 'SHOP' as const, name: same(s.user.vendorShop?.name ?? s.user.fullName), photo: s.user.vendorShop?.photoId }
            : { what: 'BROKER' as const, name: same(s.user?.fullName ?? ''), photo: s.user?.brokerProfile?.photoId };
      const key = s.listingId ?? s.projectId ?? userId;
      return { key, ...of, ref: s.listingId ?? s.projectId, photo: small(of.photo), state: s.pendingId ? 'CHECK' : 'RUNS', until: day(s.until), bill: billOf(key), reason: null, ad: null };
    });
    const where = { where: { ownerId: userId, deletedAt: null }, orderBy: { id: 'desc' }, take: MOST_ADS } as const;
    const banners = await db.siteBanner.findMany(where);
    const events = await db.siteEvent.findMany(where);
    const stateOf = (a: { id: string; ask: string | null; paidUntil: Date | null; pendingId: string | null }, photo: boolean, over: boolean): PlaceState => {
      if (!photo) return 'DRAFT';
      if (a.ask !== 'YES') return a.ask === 'NO' ? 'NO' : 'ASKED';
      if (over) return 'OVER';
      if (a.paidUntil && a.paidUntil > now) return a.pendingId ? 'CHECK' : 'RUNS';
      return billOf(a.id) ? 'CHECK' : 'PAY';
    };
    const ads = [
      ...banners.map((b): MyPlace => {
        const state = stateOf(b, b.photoId !== null, false);
        return { what: 'BANNER', ref: b.id, name: same(b.title), photo: small(b.photoId), state: state === 'PAY' && b.paidUntil ? 'OVER' : state, until: day(b.paidUntil), bill: billOf(b.id), reason: b.ask === 'NO' ? b.noReason : null, ad: { title: b.title, line: b.line, place: b.place, price: b.price, link: b.link } };
      }),
      ...events.map((e): MyPlace => {
        const state = stateOf(e, true, e.endsAt <= now);
        const { kind, cityId, place, link } = e;
        return { what: 'EVENT', ref: e.id, name: { en: e.titleEn, hi: e.titleHi, gu: e.titleGu }, photo: small(e.photoId), state, until: state === 'CHECK' ? day(e.paidUntil) : day(e.endsAt), bill: billOf(e.id), reason: e.ask === 'NO' ? e.noReason : null, ad: { kind: kind as EventKind, title: e.titleEn, about: e.aboutEn, cityId, place, startsAt: e.startsAt.toISOString(), endsAt: e.endsAt.toISOString(), link } };
      }),
    ];
    // Paid, but nothing runs before the money was seen.
    const known = new Set([...featured.map((f) => f.key), ...ads.map((a) => a.ref)]);
    const held = waiting.flatMap((b): MyPlace[] => {
      const item: PlaceItem = placeOf(b);
      if (known.has(item.ref)) return [];
      known.add(item.ref);
      return [{ what: item.what, ref: item.ref === userId ? null : item.ref, name: item.name, photo: null, state: 'CHECK', until: null, bill: b.id, reason: null, ad: null }];
    });
    return [...ads, ...held, ...featured.map(({ key: _key, ...f }) => f)];
  }

  /** A new one: Aangan looks at it first, then it is paid. So nobody pays for something that is not wanted. */
  async askBanner(member: AuthMember, input: BannerAsk): Promise<{ id: string }> {
    await this.clean([input.title, input.line, input.place, input.price]);
    return this.database.run(SYSTEM, async (db) => {
      await this.room(db, member, 'BANNER');
      const row = await db.siteBanner.create({ data: { ...input, kind: ADS_KIND[member.role as keyof typeof ADS_KIND], byName: await this.by(db, member), ownerId: member.userId, ask: 'ASKED', askedAt: new Date(), position: 0 }, select: { id: true } });
      await this.log(db, member, 'ad.ask', { of: 'BANNER', name: input.title });
      return row;
    });
  }
  async askEvent(member: AuthMember, input: EventAsk): Promise<{ id: string }> {
    await this.clean([input.title, input.about, input.place]);
    return this.database.run(SYSTEM, async (db) => {
      await this.room(db, member, 'EVENT');
      await this.city(db, input.cityId);
      const row = await db.siteEvent.create({ data: { ...eventData(input), byName: await this.by(db, member), ownerId: member.userId, ask: 'ASKED', askedAt: new Date() }, select: { id: true } });
      await this.log(db, member, 'ad.ask', { of: 'EVENT', name: input.title });
      return row;
    });
  }

  /** As long as Aangan did not say yes. What was refused is looked at again. */
  async changeBanner(member: AuthMember, id: string, input: BannerAsk): Promise<void> {
    await this.clean([input.title, input.line, input.place, input.price]);
    await this.database.run(SYSTEM, async (db) => {
      await this.open(db, member, 'BANNER', id);
      await db.siteBanner.update({ where: { id }, data: { ...input, ...AGAIN() } });
    });
  }
  async changeEvent(member: AuthMember, id: string, input: EventAsk): Promise<void> {
    await this.clean([input.title, input.about, input.place]);
    await this.database.run(SYSTEM, async (db) => {
      const { cityId } = await this.open(db, member, 'EVENT', id);
      if (input.cityId !== cityId) await this.city(db, input.cityId);
      await db.siteEvent.update({ where: { id }, data: { ...eventData(input), ...AGAIN() } });
    });
  }

  /** The request body is the picture itself; the one before leaves the storage. */
  async photo(member: AuthMember, of: AdOf, id: string, body: Readable): Promise<void> {
    await this.database.run(SYSTEM, (db) => this.open(db, member, of, id));
    const photoId = await this.keeper.keepPicture(body, 'AD');
    const before = await this.database
      .run(SYSTEM, async (db) => {
        const row = await this.open(db, member, of, id);
        await (of === 'BANNER' ? db.siteBanner.update({ where: { id }, data: { photoId } }) : db.siteEvent.update({ where: { id }, data: { photoId } }));
        return row.photoId;
      })
      .catch(async (error: unknown) => {
        await this.gone.takeAway(photoId, 'PHOTO');
        throw error;
      });
    if (before) await this.gone.takeAway(before, 'PHOTO');
  }

  /** Gone from the website at once; "Undo" brings it back. Not while a payment for it is on its way. */
  async remove(member: AuthMember, of: AdOf, id: string): Promise<void> {
    await this.database.run(SYSTEM, async (db) => {
      const where = { id, ownerId: member.userId, deletedAt: null };
      const paying = { userId: member.userId, kind: of, item: { path: ['ref'], equals: id }, OR: [{ state: 'WAITING' }, { state: 'NEW', gatewayRef: { not: null } }] };
      if ((await db.payment.count({ where: paying })) > 0) throw refusePayment('PAY_WAITS', HttpStatus.CONFLICT);
      const change = { where, data: { deletedAt: new Date() } };
      const { count } = await (of === 'BANNER' ? db.siteBanner.updateMany(change) : db.siteEvent.updateMany(change));
      if (count === 0) throw refuse('AD_GONE', HttpStatus.NOT_FOUND);
    });
  }
  async restore(member: AuthMember, of: AdOf, id: string): Promise<void> {
    await this.database.run(SYSTEM, async (db) => {
      const change = { where: { id, ownerId: member.userId, deletedAt: { gt: undoSince() } }, data: { deletedAt: null } };
      const { count } = await (of === 'BANNER' ? db.siteBanner.updateMany(change) : db.siteEvent.updateMany(change));
      if (count === 0) throw refuse('AD_GONE', HttpStatus.NOT_FOUND);
    });
  }

  private async clean(texts: (string | null)[]): Promise<void> {
    refuseWord(await this.words.current(), texts);
  }
  /** One after the other for one member: nobody fills the list of Aangan. */
  private async room(db: Db, member: AuthMember, of: AdOf): Promise<void> {
    if (member.status !== 'ACTIVE') throw refusePayment('PLACE_DEMO', HttpStatus.CONFLICT);
    if (!PLACE_ROLES[of].some((role) => role === member.role) || !(await this.prices.one(of)).on) throw refusePayment('PLACE_GONE', HttpStatus.CONFLICT);
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`ads:${member.userId}`}, 0))`;
    const his = { ownerId: member.userId, deletedAt: null };
    const count = async (where: object) => (await db.siteBanner.count({ where: { ...his, ...where } })) + (await db.siteEvent.count({ where: { ...his, ...where } }));
    if ((await count({ ask: 'ASKED' })) >= LIMITS.adsAsked || (await count({})) >= MOST_ADS) throw refuse('ADS_FULL', HttpStatus.CONFLICT);
  }
  private async open(db: Db, member: AuthMember, of: AdOf, id: string): Promise<{ photoId: string | null; cityId: string | null }> {
    const where = { id, ownerId: member.userId, deletedAt: null };
    const row = of === 'BANNER' ? await db.siteBanner.findFirst({ where, select: { ask: true, photoId: true } }) : await db.siteEvent.findFirst({ where, select: { ask: true, photoId: true, cityId: true } });
    if (!row) throw refuse('AD_GONE', HttpStatus.NOT_FOUND);
    if (row.ask === 'YES') throw refuse('AD_DECIDED', HttpStatus.CONFLICT);
    return { photoId: row.photoId, cityId: 'cityId' in row ? (row.cityId as string | null) : null };
  }
  private async city(db: Db, id: string | null): Promise<void> {
    if (id && !(await db.listEntry.findFirst({ where: { id, kind: 'CITY', hiddenAt: null }, select: { id: true } }))) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
  }
  /** The firm, or his name; never the name of a private owner. */
  private async by(db: Db, member: AuthMember): Promise<string | null> {
    if (member.role === 'CUSTOMER') return null;
    const [row] = await db.$queryRaw<{ name: string }[]>`SELECT COALESCE(payer_firm_of(u.id, u.role::text), u.full_name) AS name FROM users u WHERE u.id = ${member.userId}::uuid`;
    return row ? row.name.slice(0, LIMITS.bannerSmall).trim() : null;
  }
  private log(db: Db, member: AuthMember, action: 'ad.ask', details: { of: AdOf; name: string }): Promise<void> {
    return writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action, entityType: 'user', entityId: member.userId, details });
  }
}

const AGAIN = () => ({ ask: 'ASKED', askedAt: new Date(), noReason: null });
/** He writes in one language; Super Admin can put it into the others (Super Admin > Events). */
const eventData = ({ title, about, startsAt, endsAt, ...rest }: EventAsk) => ({ ...rest, titleEn: title, titleHi: title, titleGu: title, aboutEn: about, aboutHi: about, aboutGu: about, startsAt: new Date(startsAt), endsAt: new Date(endsAt) });

/** His page on the website, when it is filled in. */
async function ownPage(db: Db, { userId, role }: Pick<AuthMember, 'userId' | 'role'>): Promise<{ link: string; name: string } | null> {
  if (role === 'VENDOR') {
    const shop = await publicShop(db, userId);
    return shop && { link: `/vendors/${shop.id}`, name: shop.name };
  }
  if (role === 'BROKER') {
    const [row] = await db.$queryRaw<{ id: string; name: string }[]>`SELECT p.id, u.full_name AS name FROM broker_profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ${userId}::uuid AND ${PUBLIC_PROFILE}`;
    return row ? { link: `/brokers/${row.id}`, name: row.name } : null;
  }
  if (role !== 'BUILDER' && role !== 'DEVELOPER') return null;
  const company = await db.company.findFirst({ where: { ownerId: userId, sinceYear: { not: null } }, select: { id: true, name: true } });
  return company?.name ? { link: `/builders/${company.id}`, name: company.name } : null;
}
