import type { Readable } from 'node:stream';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { MOST_BROKER_AREAS } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { GoneFilesService } from '../listings/gone-files.service.js';
import { ListingFilesService } from '../listings/listing-files.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { yearsSince, sinceYearOf } from './broker-cards.js';

export interface BrokerProfileInput {
  office: string;
  address: string | null;
  years: number;
  areaIds: string[];
}
export interface Pictures {
  photo: string | null;
  /** The same, big. */
  picture: string | null;
}
/** His own profile, as he changes it. */
export interface OwnBrokerProfile extends Pictures {
  /** Of his public page; null = everybody sees nothing yet, because something is missing. */
  publicId: string | null;
  /** His short ID: another broker finds him by it (Phase 5.6). null = he has not saved a profile yet. */
  code: number | null;
  name: string;
  city: string | null;
  office: string | null;
  address: string | null;
  years: number | null;
  areaIds: string[];
  sold: number;
  /** The areas of his city in Super Admin's list. */
  choices: (Names & { id: string })[];
}

const NAME = { id: true, nameEn: true, nameHi: true, nameGu: true } as const;
/** A list for a form is short. */
const MOST_CHOICES = 500;

/** "My profile" of a broker (P4 Profile; Phase 5.1). */
@Injectable()
export class BrokerProfileService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly files: ListingFilesService,
    private readonly gone: GoneFilesService,
  ) {}

  read(member: AuthMember): Promise<OwnBrokerProfile> {
    return this.database.run(actorOf(member), async (db) => {
      const user = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { fullName: true, city: true, brokerProfile: { include: { areas: { select: { areaId: true } } } } } });
      const own = user.brokerProfile;
      const choices = await this.choices(db, user.city);
      const [sold] = await db.$queryRaw<{ n: bigint }[]>`SELECT n FROM broker_sold(ARRAY[${member.userId}::uuid])`;
      return {
        publicId: own?.office && own.sinceYear ? own.id : null,
        code: own?.code ?? null,
        name: user.fullName,
        city: user.city,
        office: own?.office ?? null,
        address: own?.address ?? null,
        years: own?.sinceYear ? yearsSince(own.sinceYear) : null,
        ...this.pictures(own?.photoId),
        areaIds: (own?.areas ?? []).map((a) => a.areaId).filter((id) => choices.some((c) => c.id === id)),
        sold: Number(sold?.n ?? 0),
        choices: choices.map((c) => ({ id: c.id, ...names(c) })),
      };
    });
  }

  async save(member: AuthMember, input: BrokerProfileInput): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const { city } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true } });
      const allowed = new Set((await this.choices(db, city)).map((c) => c.id));
      const areas = [...new Set(input.areaIds)];
      if (areas.length > MOST_BROKER_AREAS || areas.some((id) => !allowed.has(id))) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
      const data = { office: input.office, address: input.address, sinceYear: sinceYearOf(input.years) };
      const { id } = await db.brokerProfile.upsert({ where: { userId: member.userId }, create: { userId: member.userId, ...data }, update: data, select: { id: true } });
      await db.brokerArea.deleteMany({ where: { profileId: id, areaId: { notIn: areas } } });
      await db.brokerArea.createMany({ data: areas.map((areaId) => ({ profileId: id, areaId })), skipDuplicates: true });
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'broker.profile', entityType: 'user', entityId: member.userId });
    });
  }

  /** The request body is the picture itself; the one before goes from the storage. */
  async photo(member: AuthMember, body: Readable): Promise<Pictures> {
    mayAdd(member);
    const photoId = await this.files.keepPicture(body, 'FACE');
    await this.swap(member, photoId).catch(async (error: unknown) => {
      await this.gone.takeAway(photoId, 'PHOTO');
      throw error;
    });
    return this.pictures(photoId);
  }

  async removePhoto(member: AuthMember): Promise<void> {
    await this.swap(member, null);
  }

  private pictures(id: string | null | undefined): Pictures {
    const link = (size: 'small' | 'big') => (id ? fileLink(this.config.hashSecret, id, size) : null);
    return { photo: link('small'), picture: link('big') };
  }

  private async swap(member: AuthMember, photoId: string | null): Promise<void> {
    const before = await this.database.run(actorOf(member), async (db) => {
      // Held until the end: of two pictures at once, the one that lost leaves the storage too.
      const [own] = await db.$queryRaw<{ photo_id: string | null }[]>`SELECT photo_id FROM broker_profiles WHERE user_id = ${member.userId}::uuid FOR UPDATE`;
      if (own || photoId) await db.brokerProfile.upsert({ where: { userId: member.userId }, create: { userId: member.userId, photoId }, update: { photoId } });
      return own?.photo_id;
    });
    if (before) await this.gone.takeAway(before, 'PHOTO');
  }

  /** The areas of his city. His city is typed, so it is found by its name in any of the three languages. */
  private async choices(db: Db, city: string | null) {
    const known = city?.trim();
    if (!known) return [];
    const like = { equals: known, mode: 'insensitive' } as const;
    const place = await db.listEntry.findFirst({ where: { kind: 'CITY', hiddenAt: null, OR: [{ nameEn: like }, { nameHi: like }, { nameGu: like }] }, select: { id: true } });
    return place ? db.listEntry.findMany({ where: { kind: 'AREA', parentId: place.id, hiddenAt: null }, orderBy: { nameEn: 'asc' }, take: MOST_CHOICES, select: NAME }) : [];
  }
}
