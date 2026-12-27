import type { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import { type ReraState, ReraService } from '../account/rera.service.js';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { GoneFilesService } from '../listings/gone-files.service.js';
import { FileKeeper } from '../listings/file-keeper.service.js';
import { mayAdd } from '../listings/listing-refusal.js';

export interface CompanyInput {
  name: string;
  since: number;
  about: string | null;
  address: string | null;
}
export const COMPANY_PICTURES = ['logo', 'banner'] as const;
export type CompanyPicture = (typeof COMPANY_PICTURES)[number];
export interface CompanyPictures {
  /** Links that work for an hour or two. */
  logo: string | null;
  banner: string | null;
}
/** The company as its owner changes it. */
export interface OwnCompany extends CompanyPictures {
  /** Of its public page; null = everybody sees nothing yet, because something is missing. */
  publicId: string | null;
  name: string | null;
  since: number | null;
  about: string | null;
  address: string | null;
  city: string | null;
  rera: ReraState;
}

/** "My company" of a builder (P2 Company; Phase 6.1) and of a developer (P3 Company; Phase 7.1). */
@Injectable()
export class CompanyService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly keeper: FileKeeper,
    private readonly gone: GoneFilesService,
    private readonly rera: ReraService,
  ) {}

  read(member: AuthMember): Promise<OwnCompany> {
    return this.database.run(actorOf(member), async (db) => {
      const { city, company: own } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true, company: true } });
      return {
        publicId: own?.name && own.sinceYear ? own.id : null,
        name: own?.name ?? null,
        since: own?.sinceYear ?? null,
        about: own?.about ?? null,
        address: own?.address ?? null,
        city,
        ...this.pictures(own),
        rera: await this.rera.state(db, member.userId),
      };
    });
  }

  async save(member: AuthMember, { name, since, about, address }: CompanyInput): Promise<void> {
    mayAdd(member);
    const data = { name, sinceYear: since, about, address };
    await this.database.run(actorOf(member), async (db) => {
      const { id } = await db.company.upsert({ where: { ownerId: member.userId }, create: { ownerId: member.userId, ...data }, update: data, select: { id: true } });
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'company.profile', entityType: 'company', entityId: id });
    });
  }

  /** The request body is the picture itself; the one before goes from the storage. */
  async picture(member: AuthMember, which: CompanyPicture, body: Readable): Promise<CompanyPictures> {
    mayAdd(member);
    const id = await this.keeper.keepPicture(body, which === 'logo' ? 'LOGO' : 'BANNER');
    await this.swap(member, which, id).catch(async (error: unknown) => {
      await this.gone.takeAway(id, 'PHOTO');
      throw error;
    });
    return this.pictures(await this.database.run(actorOf(member), (db) => db.company.findUnique({ where: { ownerId: member.userId }, select: { logoId: true, bannerId: true } })));
  }

  async removePicture(member: AuthMember, which: CompanyPicture): Promise<void> {
    await this.swap(member, which, null);
  }

  private pictures(own: { logoId: string | null; bannerId: string | null } | null): CompanyPictures {
    const link = (id: string | null | undefined) => (id ? fileLink(this.config.hashSecret, id, 'big') : null);
    return { logo: link(own?.logoId), banner: link(own?.bannerId) };
  }

  private async swap(member: AuthMember, which: CompanyPicture, id: string | null): Promise<void> {
    const field = which === 'logo' ? 'logoId' : 'bannerId';
    const before = await this.database.run(actorOf(member), async (db) => {
      // Held until the end: of two pictures at once, the one that lost leaves the storage too.
      const [own] = await db.$queryRaw<{ logoId: string | null; bannerId: string | null }[]>`SELECT logo_id AS "logoId", banner_id AS "bannerId" FROM companies WHERE owner_id = ${member.userId}::uuid FOR UPDATE`;
      if (own || id) await db.company.upsert({ where: { ownerId: member.userId }, create: { ownerId: member.userId, [field]: id }, update: { [field]: id } });
      return own?.[field];
    });
    if (before) await this.gone.takeAway(before, 'PHOTO');
  }
}
