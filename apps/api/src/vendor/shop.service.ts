import type { Readable } from 'node:stream';
import type { Pin } from '@aangan/validation';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type ReraState, ReraService, shopIdentity } from '../account/rera.service.js';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { areasOfCity } from '../listings/city-areas.js';
import { FileKeeper } from '../listings/file-keeper.service.js';
import { GoneFilesService } from '../listings/gone-files.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { type ShopStars, shopStars } from './shop-stars.js';

export interface ShopInput {
  name: string;
  address: string | null;
  opensAt: number | null;
  closesAt: number | null;
  closedDays: number[];
  /** On the map, for everybody (Phase 8.3). */
  pin?: Pin | null;
  categoryIds: string[];
  areaIds: string[];
}
export interface ShopPictures {
  photo: string | null;
  /** The same, big. */
  picture: string | null;
}
type Choice = Names & { id: string };
/** His own shop, as he changes it. */
export interface OwnShop extends Omit<ShopInput, 'name' | 'pin'>, ShopPictures {
  /** Of its public page; null = everybody sees nothing yet, because something is missing. */
  publicId: string | null;
  name: string | null;
  city: string | null;
  pin: Pin | null;
  /** What Super Admin's list has, and the areas of his city. */
  categories: Choice[];
  areas: Choice[];
  /** "Verified" (P6; Phase 8.4). */
  badge: ReraState;
}

const NAME = { id: true, nameEn: true, nameHi: true, nameGu: true } as const;
/** A list for a form is short. */
const MOST_CATEGORIES = 100;

/** "My shop" of a vendor (P6 Business profile, category and service area; Phase 8.1). */
@Injectable()
export class ShopService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly keeper: FileKeeper,
    private readonly gone: GoneFilesService,
    private readonly badges: ReraService,
  ) {}

  read(member: AuthMember): Promise<OwnShop> {
    return this.database.run(actorOf(member), async (db) => {
      const { city, vendorShop: own } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true, vendorShop: { include: { categories: { select: { categoryId: true } }, areas: { select: { areaId: true } } } } } });
      const [categories, areas] = [await kinds(db), await areasOfCity(db, city)];
      const categoryIds = (own?.categories ?? []).map((c) => c.categoryId).filter((id) => categories.some((c) => c.id === id));
      return {
        publicId: own?.name && categoryIds.length ? own.id : null,
        name: own?.name ?? null,
        city,
        address: own?.address ?? null,
        opensAt: own?.opensAt ?? null,
        closesAt: own?.closesAt ?? null,
        closedDays: own?.closedDays ?? [],
        pin: own ? pinOf(own) : null,
        ...this.pictures(own?.photoId),
        categoryIds,
        areaIds: (own?.areas ?? []).map((a) => a.areaId).filter((id) => areas.some((a) => a.id === id)),
        categories: categories.map((e) => ({ id: e.id, ...names(e) })),
        areas: areas.map((e) => ({ id: e.id, ...names(e) })),
        badge: await this.badges.state(db, member.userId, 'SHOP'),
      };
    });
  }

  /** Only the badge: Home needs nothing else of the shop. */
  badge(member: AuthMember): Promise<ReraState> {
    return this.database.run(actorOf(member), (db) => this.badges.state(db, member.userId, 'SHOP'));
  }

  async save(member: AuthMember, { categoryIds, areaIds, pin, ...rest }: ShopInput): Promise<void> {
    mayAdd(member);
    const data = { ...rest, ...(pin === undefined ? {} : { lat: pin?.lat ?? null, lng: pin?.lng ?? null }) };
    await this.database.run(actorOf(member), async (db) => {
      const { city } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true } });
      const known = new Set([...(await kinds(db)), ...(await areasOfCity(db, city))].map((e) => e.id));
      if ([...categoryIds, ...areaIds].some((id) => !known.has(id))) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
      const { id: shopId } = await db.vendorShop.upsert({ where: { userId: member.userId }, create: { userId: member.userId, ...data }, update: data, select: { id: true } });
      await db.vendorCategory.deleteMany({ where: { shopId, categoryId: { notIn: categoryIds } } });
      await db.vendorCategory.createMany({ data: categoryIds.map((categoryId) => ({ shopId, categoryId })), skipDuplicates: true });
      await db.vendorArea.deleteMany({ where: { shopId, areaId: { notIn: areaIds } } });
      await db.vendorArea.createMany({ data: areaIds.map((areaId) => ({ shopId, areaId })), skipDuplicates: true });
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'vendor.shop', entityType: 'user', entityId: member.userId });
    });
  }

  /** "Verified": Super Admin looks at the shop, its name and its address. Only a shop that everybody sees and that says where it is. */
  async askBadge(member: AuthMember): Promise<void> {
    mayAdd(member);
    const { publicId, name, address } = await this.read(member);
    const identity = shopIdentity({ name, address });
    if (!publicId || !identity) throw refuse('SHOP_NOT_READY', HttpStatus.CONFLICT);
    await this.badges.ask(member, identity, 'SHOP');
  }

  takeBadgeBack(member: AuthMember): Promise<void> {
    return this.badges.takeBack(member, 'SHOP');
  }

  /** What customers say of him: the same numbers as everybody sees. */
  stars(member: AuthMember): Promise<ShopStars> {
    return this.database.run({ kind: 'system', reason: 'stars of the own shop, only all together' }, (db) => shopStars(db, member.userId));
  }

  /** The request body is the picture itself; the one before goes from the storage. */
  async photo(member: AuthMember, body: Readable): Promise<ShopPictures> {
    mayAdd(member);
    const photoId = await this.keeper.keepPicture(body, 'FACE');
    await this.swap(member, photoId).catch(async (error: unknown) => {
      await this.gone.takeAway(photoId, 'PHOTO');
      throw error;
    });
    return this.pictures(photoId);
  }

  async removePhoto(member: AuthMember): Promise<void> {
    await this.swap(member, null);
  }

  private pictures(id: string | null | undefined): ShopPictures {
    const link = (size: 'small' | 'big') => (id ? fileLink(this.config.hashSecret, id, size) : null);
    return { photo: link('small'), picture: link('big') };
  }

  private async swap(member: AuthMember, photoId: string | null): Promise<void> {
    const before = await this.database.run(actorOf(member), async (db) => {
      // Held until the end: of two pictures at once, the one that lost leaves the storage too.
      const [own] = await db.$queryRaw<{ photo_id: string | null }[]>`SELECT photo_id FROM vendor_shops WHERE user_id = ${member.userId}::uuid FOR UPDATE`;
      if (own || photoId) await db.vendorShop.upsert({ where: { userId: member.userId }, create: { userId: member.userId, photoId }, update: { photoId } });
      return own?.photo_id;
    });
    if (before) await this.gone.takeAway(before, 'PHOTO');
  }
}

export const pinOf = ({ lat, lng }: { lat: unknown; lng: unknown }): Pin | null => (lat && lng ? { lat: Number(lat), lng: Number(lng) } : null);
/** What a shop can do: Super Admin's list, in his order. */
export const kinds = (db: Db) => db.listEntry.findMany({ where: { kind: 'VENDOR', hiddenAt: null }, orderBy: { id: 'asc' }, take: MOST_CATEGORIES, select: NAME });
