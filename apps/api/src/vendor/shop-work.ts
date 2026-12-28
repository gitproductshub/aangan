import type { RateUnit, ShopFileKind } from '@aangan/validation';
import type { Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { STILL_THERE } from '../listings/listing-files.js';

/** One thing a shop sells or does (P6 "Product / service photo and rate list"; Phase 8.2), the same for the vendor and for everybody. */
export interface ServiceView {
  id: string;
  name: string;
  about: string | null;
  /** Whole rupees for one `unit`; null = ask for the price. */
  rate: number | null;
  unit: RateUnit | null;
  /** Links that work for an hour or two: small and big. */
  photo: string | null;
  picture: string | null;
}
/** A photo or a video of old work (P6 Portfolio). */
export interface ShopFileView {
  id: string;
  kind: ShopFileKind;
  url: string;
  small: string | null;
  name: null;
  bytes: number;
  width: number | null;
  height: number | null;
  seconds: number | null;
}

export const SERVICE = { id: true, name: true, about: true, rate: true, unit: true, photoId: true } as const;
export const serviceView = (secret: string, { photoId, unit, ...s }: { id: string; name: string; about: string | null; rate: number | null; unit: string | null; photoId: string | null }): ServiceView => ({
  ...s,
  unit: unit as RateUnit | null,
  photo: photoId && fileLink(secret, photoId, 'small'),
  picture: photoId && fileLink(secret, photoId, 'big'),
});
export function shopFile(secret: string, { id, kind, bytes, width, height, seconds }: { id: string; kind: string; bytes: number; width: number | null; height: number | null; seconds: number | null }): ShopFileView {
  const photo = kind === 'PHOTO';
  return { id, kind: kind as ShopFileKind, url: fileLink(secret, id, photo ? 'big' : 'file'), small: photo ? fileLink(secret, id, 'small') : null, name: null, bytes, width, height, seconds };
}

/** All that a shop shows of its work; never many (MOST_SERVICES, SHOP_FILES). The caller decides who may see this shop. */
export async function shopWork(db: Db, secret: string, shopId: string): Promise<{ services: ServiceView[]; files: ShopFileView[] }> {
  const services = await db.vendorService.findMany({ where: { ...STILL_THERE, shopId }, orderBy: { id: 'asc' }, select: SERVICE });
  const files = await db.vendorFile.findMany({ where: { ...STILL_THERE, shopId }, orderBy: [{ kind: 'asc' }, { position: 'asc' }, { id: 'asc' }] });
  return { services: services.map((s) => serviceView(secret, s)), files: files.map((f) => shopFile(secret, f)) };
}
