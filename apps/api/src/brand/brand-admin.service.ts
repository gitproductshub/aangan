import type { Readable } from 'node:stream';
import { isDeepStrictEqual } from 'node:util';
import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type Brand, BRAND_PICTURES, type BrandPicture, brandProblem } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import type { Prisma } from '../generated/prisma/client.js';
import { FileKeeper } from '../listings/file-keeper.service.js';
import { GoneFilesService } from '../listings/gone-files.service.js';
import { brandOf, BrandService } from './brand.service.js';

/** Links to the pictures of a version, each for an hour or two. */
type PictureLinks = Record<BrandPicture, string | null>;
export interface BrandView {
  brand: Brand;
  pictures: PictureLinks;
}
export interface BrandVersionView extends BrandView {
  id: string;
  at: string;
  reason: string;
  /** What is another one than in the version before. */
  changed: (keyof Brand)[];
}
const DAY_MS = 86_400_000;
/** So many at a time; the rest with the next publish. */
const OLD_AT_ONCE = 50;
const refuse = (code: string, status = HttpStatus.BAD_REQUEST) => new HttpException({ statusCode: status, code }, status);
const differs = (a: Brand, b: Brand) => (Object.keys(a) as (keyof Brand)[]).filter((part) => !isDeepStrictEqual(a[part], b[part]));

/** Aangan control > Branding (P1 "Branding: naam, tagline, logo ... Preview aur Publish button, rollback"; Phase 10.12). */
@Injectable()
export class BrandAdminService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly brand: BrandService,
    private readonly keeper: FileKeeper,
    private readonly gone: GoneFilesService,
  ) {}

  async view(): Promise<BrandView> {
    this.brand.forget();
    const { brand } = await this.brand.current();
    return this.seen(brand);
  }

  /** The newest one first; it is the one that counts. */
  async versions(admin: AuthMember, query: ListQuery): Promise<ListPage<BrandVersionView>> {
    return this.database.run(actorOf(admin), async (db) => {
      const page = await readListPage(admin.role, query, 'desc', ({ where, ...rest }) => db.brandVersion.findMany({ where, ...rest }), () => db.brandVersion.count());
      const last = page.items.at(-1);
      const before = last && (await db.brandVersion.findFirst({ where: { id: { lt: last.id } }, orderBy: { id: 'desc' } }));
      const all = [...page.items, ...(before ? [before] : [])].map((v) => brandOf(v.data));
      return { ...page, items: page.items.map((v, i) => ({ id: v.id, at: v.createdAt.toISOString(), reason: v.reason, changed: differs(all[i]!, all[i + 1] ?? brandOf(null)), ...this.seen(all[i]!) })) };
    });
  }

  /** The request body is the picture itself. Nothing is changed by it: it stands in the preview till he publishes. */
  async picture(admin: AuthMember, kind: BrandPicture, body: Readable): Promise<{ id: string; link: string }> {
    const id = await this.keeper.keepBrand(body, kind.startsWith('logo'));
    try {
      await this.database.run(actorOf(admin), (db) => db.brandPicture.create({ data: { id, kind } }));
    } catch (error) {
      await this.gone.takeAway(id, 'PHOTO');
      throw error;
    }
    return { id, link: fileLink(this.config.hashSecret, id, 'big') };
  }

  /** Website, app and emails have it together, within half a minute. */
  async publish(admin: AuthMember, wanted: Brand, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    // Plain data, as it comes back out of the database: only so the two can be compared.
    const next = JSON.parse(JSON.stringify(wanted)) as Brand;
    if (brandProblem(next)) throw refuse('BRAND_NOT_RIGHT');
    await this.database.run(actorOf(admin), async (db) => {
      const ids = BRAND_PICTURES.flatMap((kind) => (next[kind] ? [{ id: next[kind], kind }] : []));
      const known = await db.brandPicture.findMany({ where: { id: { in: ids.map((p) => p.id) } }, take: ids.length || 1 });
      if (ids.some((p) => !known.some((k) => k.id === p.id && k.kind === p.kind))) throw refuse('BRAND_NOT_RIGHT');
      await this.write(db, admin, next, reason, 'brand.publish');
    });
    this.brand.forget();
    await this.tidy(admin);
  }

  async back(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    await this.database.run(actorOf(admin), async (db) => {
      const old = await db.brandVersion.findUnique({ where: { id } });
      if (!old) throw refuse('NOT_FOUND', HttpStatus.NOT_FOUND);
      await this.write(db, admin, brandOf(old.data), reason, 'brand.back');
    });
    this.brand.forget();
  }

  private async write(db: Db, admin: AuthMember, next: Brand, reason: string, action: 'brand.publish' | 'brand.back'): Promise<void> {
    const now = brandOf((await db.brandVersion.findFirst({ orderBy: { id: 'desc' }, select: { data: true } }))?.data);
    const changed = differs(next, now);
    // Two taps, or two windows: the same again is no new version.
    if (changed.length === 0) return;
    // Aangan's own account (its properties) carries the name of now; what was signed keeps the name of that day.
    if (changed.includes('name')) await db.user.updateMany({ where: { isHouse: true }, data: { fullName: next.name?.en ?? 'Aangan' } });
    const { id } = await db.brandVersion.create({ data: { data: next as unknown as Prisma.InputJsonValue, reason }, select: { id: true } });
    const name = changed.includes('name') ? { from: now.name?.en ?? 'Aangan', to: next.name?.en ?? 'Aangan' } : {};
    await writeAudit(db, { actorUserId: admin.userId, actorRole: 'SUPER_ADMIN', action, entityType: 'brand', entityId: id, details: { parts: changed, ...name, reason } });
  }

  /** Pictures that were sent but never published. */
  private async tidy(admin: AuthMember): Promise<void> {
    const old = await this.database.run(actorOf(admin), (db) =>
      db.$queryRaw<{ id: string }[]>`
        SELECT p.id FROM brand_pictures p
        WHERE p.created_at < ${new Date(Date.now() - DAY_MS)}
          AND NOT EXISTS (SELECT 1 FROM brand_versions v WHERE v.data->>p.kind = p.id::text)
        LIMIT ${OLD_AT_ONCE}`,
    );
    for (const { id } of old) if (await this.gone.takeAway(id, 'PHOTO')) await this.database.run(actorOf(admin), (db) => db.brandPicture.deleteMany({ where: { id } }));
  }

  private seen(brand: Brand): BrandView {
    const link = (kind: BrandPicture) => (brand[kind] ? fileLink(this.config.hashSecret, brand[kind], 'big') : null);
    return { brand, pictures: { logo: link('logo'), logoDark: link('logoDark'), icon: link('icon'), favicon: link('favicon') } };
  }
}
