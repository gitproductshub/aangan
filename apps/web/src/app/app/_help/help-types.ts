import type { Furnishing, ListingPurpose, Possession, PropertyForm, Tenant, Zone } from '@aangan/validation';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { FIRST } from '../_admin/useList';
import { noWish, type Wish } from '../_find/find-types';
import { keepFind } from '../_find/kept';
import type { Names } from '../_property/property-types';

/** Answer of GET /requirements (apps/api/src/help/requirements.service.ts). */
export interface Need {
  id: string;
  purpose: ListingPurpose;
  typeId: string;
  cityId: string;
  areaId: string | null;
  min: number | null;
  max: number;
  bhk: number | null;
  furnishing: Furnishing | null;
  tenant: Tenant | null;
  possession: Possession | null;
  zone: Zone | null;
  road: boolean;
  note: string | null;
  type: Names;
  form: PropertyForm;
  city: Names;
  area: Names | null;
  open: boolean;
  at: string;
  /** Properties that fit and are up now; null = it is closed. */
  found: number | null;
}

/** The same wish as in the search, so both ask the same questions. */
export function wishOf(need: Need): Wish {
  const { purpose, typeId, form, cityId, areaId, min, max, bhk, furnishing, tenant, possession, zone, road } = need;
  return {
    ...noWish(purpose),
    typeId,
    form,
    cityId,
    areaId,
    min,
    max,
    more: { ...(bhk && { bhk }), ...(furnishing && { furnishing }), ...(tenant && { tenants: tenant }), ...(possession && { possession }), ...(zone && { zone }), ...(road && { road }) },
  };
}
export function bodyOf({ purpose, typeId, cityId, areaId, min, max, more }: Wish, note: string): object {
  const { bhk = null, furnishing = null, tenants = null, possession = null, zone = null, road = false } = more;
  return { purpose, typeId, cityId, areaId, min, max, bhk, furnishing, tenant: tenants, possession, zone, road, note: note.trim() || null };
}
/** The search opens with this wish. `wide`: only the kind and the city, when nothing fits all of it. */
export function seeInSearch(memberId: string, need: Need, wide: boolean): void {
  const wish = wishOf(need);
  keepFind(memberId, { wish: wide ? { ...wish, areaId: null, min: null, max: null, more: {} } : wish, text: '', place: FIRST, open: false, cityKnown: true });
}

export function helpWrong(code: string | undefined, t: Messages['help']['wrong'], most: number): string {
  switch (code) {
    case 'NEEDS_FULL':
      return fill(t.FULL, { n: most });
    case 'NEED_GONE':
      return t.GONE;
    case 'REPORTED_ALREADY':
      return t.REPORTED;
    case 'REPORT_DAY_FULL':
      return t.DAY;
    case 'LISTING_GONE':
    case 'LISTING_CHANGED':
      return t.CLOSED;
    default:
      return t.FAIL;
  }
}
