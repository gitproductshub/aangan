import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Brand, BRAND_COLOR, brandColors, SOCIALS } from '@aangan/validation';
import { DatabaseService } from '../database/database.service.js';
import { fileKey } from '../files/file-links.js';
import { iconOnGround, ownMark } from '../files/photo.js';
import sharp from 'sharp';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';

/** Aangan as it came: every part of it is our own. */
export const OWN_BRAND: Brand = {
  name: null,
  tagline: null,
  logo: null,
  logoDark: null,
  icon: null,
  favicon: null,
  color: null,
  footer: null,
  email: null,
  social: Object.fromEntries(SOCIALS.map((kind) => [kind, null])) as Brand['social'],
  title: null,
  about: null,
};
export const brandOf = (data: unknown): Brand => {
  const stored = (data ?? {}) as Partial<Brand>;
  return { ...OWN_BRAND, ...stored, social: { ...OWN_BRAND.social, ...stored.social } };
};
/** What the website and the app show of it; a picture is only "there is one". */
export interface PublicBrand extends Omit<Brand, 'logo' | 'logoDark' | 'icon' | 'favicon'> {
  /** Of the version that counts; null = Aangan as it came. It stands in the address of the pictures, so a new one is seen at once. */
  version: string | null;
  logo: boolean;
  logoDark: boolean;
  icon: boolean;
  favicon: boolean;
}
/** The pictures under their public names: what each one is made of, and its size. */
export const BRAND_FILES = ['logo', 'logo-dark', 'favicon', 'icon-180', 'icon-192', 'icon-512', 'maskable-512'] as const;
export type BrandFile = (typeof BRAND_FILES)[number];

const CACHE_MS = 15_000;
const KEPT_VERSIONS = 3;
interface Known {
  version: string | null;
  brand: Brand;
}

/** The branding of now (P1 Master Control "Branding"; Phase 10.12): asked for by the website, the app, the emails and the notifications. */
@Injectable()
export class BrandService {
  private readonly logger = new Logger('Brand');
  private known: (Known & { at: number }) | null = null;
  /** A handful of small pictures, of the last few versions only. */
  private readonly pictures = new Map<string, { brand: Brand; files: Map<BrandFile, Promise<Buffer | null>> }>();
  private sign: { version: string | null; svg: Buffer } | null = null;

  constructor(
    private readonly database: DatabaseService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
  ) {}

  /** Never throws: without an answer of the database what was known goes on. */
  async current(): Promise<Known> {
    if (this.known && Date.now() - this.known.at < CACHE_MS) return this.known;
    try {
      const row = await this.database.run({ kind: 'system', reason: 'branding' }, (db) => db.brandVersion.findFirst({ orderBy: { id: 'desc' }, select: { id: true, data: true } }));
      this.known = { version: row?.id ?? null, brand: brandOf(row?.data), at: Date.now() };
      return this.known;
    } catch (error) {
      this.logger.error(`The branding did not come: ${error instanceof Error ? error.name : 'unknown error'}`);
      return this.known ?? { version: null, brand: OWN_BRAND };
    }
  }

  forget(): void {
    this.known = null;
  }

  async forEverybody(): Promise<PublicBrand> {
    const { version, brand } = await this.current();
    const { name, tagline, color, footer, email, social, title, about } = brand;
    return { version, name, tagline, color, footer, email, social, title, about, logo: brand.logo !== null, logoDark: brand.logoDark !== null, icon: brand.icon !== null, favicon: (brand.favicon ?? brand.icon) !== null };
  }

  /** For emails and notifications: the name in each language, the colour that white words can be read on, and the icon. */
  async look(): Promise<Look> {
    const { version, brand } = await this.current();
    return {
      name: brand.name,
      tagline: brand.tagline,
      email: brand.email,
      color: brand.color && brand.color !== BRAND_COLOR ? (brandColors(brand.color).light.primary ?? null) : null,
      icon: brand.icon && version ? brandFileLink('icon-192', version) : null,
    };
  }

  /** The sign that goes on new photos: true = ours. */
  async mark(): Promise<true | Buffer> {
    const { version, brand } = await this.current();
    if (!brand.name && !brand.logo && !brand.logoDark) return true;
    if (this.sign?.version !== version) {
      const dark = await this.file('logo-dark');
      this.sign = { version, svg: ownMark(dark ?? (await this.file('logo')), dark !== null) };
    }
    return this.sign!.svg;
  }

  /** null = there is none of its own. An older version is still answered: a page that came a moment before the last publish asks for it. */
  async file(name: BrandFile, asked?: string): Promise<Buffer | null> {
    const now = await this.current();
    const version = asked ?? now.version;
    if (!version) return null;
    let kept = this.pictures.get(version);
    if (!kept) {
      const brand = version === now.version ? now.brand : await this.older(version);
      if (!brand) return null;
      kept = { brand, files: new Map() };
      this.pictures.set(version, kept);
      const first = this.pictures.keys().next().value;
      if (this.pictures.size > KEPT_VERSIONS && first) this.pictures.delete(first);
    }
    const { brand, files } = kept;
    const ready = files.get(name) ?? this.make(name, brand);
    files.set(name, ready);
    try {
      return await ready;
    } catch (error) {
      files.delete(name);
      this.logger.error(`A picture of the branding was not read: ${error instanceof Error ? error.message : 'unknown error'}`);
      return null;
    }
  }

  private async older(id: string): Promise<Brand | null> {
    const row = await this.database.run({ kind: 'system', reason: 'branding' }, (db) => db.brandVersion.findUnique({ where: { id }, select: { data: true } }));
    return row && brandOf(row.data);
  }

  private async make(name: BrandFile, brand: Brand): Promise<Buffer | null> {
    if (name === 'logo') return this.read(brand.logo, 'big');
    if (name === 'logo-dark') return this.read(brand.logoDark, 'big');
    if (name === 'favicon') {
      const own = await this.read(brand.favicon ?? brand.icon, 'small');
      return own && sharp(own).resize(48, 48).png().toBuffer();
    }
    const icon = await this.read(brand.icon, name === 'icon-192' ? 'small' : 'big');
    // An iPhone fills what is see-through with black, Android cuts a circle out of the "maskable" one.
    if (icon && name === 'icon-180') return iconOnGround(icon, 180, 1);
    return icon && name === 'maskable-512' ? iconOnGround(icon, 512, 0.74) : icon;
  }

  private async read(id: string | null, size: 'big' | 'small'): Promise<Buffer | null> {
    const file = id && (await this.storage?.get(fileKey(id, size)));
    return file ? Buffer.concat(await file.body.toArray()) : null;
  }
}

export interface Look extends Pick<Brand, 'name' | 'tagline' | 'email'> {
  color: string | null;
  icon: string | null;
}
const brandFileLink = (name: BrandFile, version: string) => `/api/v1/site/brand/${name}?v=${version}`;
