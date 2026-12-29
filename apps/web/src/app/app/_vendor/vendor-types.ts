import type { Pin } from '@aangan/validation';
import type { ShopHours } from '../../../components/vendor/shop-look';
import type { Rera } from '../ReraRow';
import type { Names } from '../_property/property-types';

export type Choice = Names & { id: string };
/** GET /vendor/shop (apps/api/src/vendor/shop.service.ts). */
export interface OwnShop extends ShopHours {
  publicId: string | null;
  name: string | null;
  city: string | null;
  address: string | null;
  pin: Pin | null;
  photo: string | null;
  picture: string | null;
  categoryIds: string[];
  areaIds: string[];
  categories: Choice[];
  areas: Choice[];
  /** "Verified" (P6; Phase 8.4): `verified` and `waiting` are the name and address that were checked or are being checked. */
  badge: Rera;
}
