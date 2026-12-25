import type { AreaUnit, Furnishing, ListingFields, ListingPurpose, PropertyForm, Tenant } from '@aangan/validation';
import type { Prisma } from '../generated/prisma/client.js';
import { type ListingFile, listingFile, STILL_THERE } from './listing-files.js';
import { FULL, LINE, type ListingRow, listingFull, type Names, names } from './listing-view.js';

/**
 * A property as somebody who looks for one sees it (V3-3; Phase 3.6). Named field by field: never the owner, the full address, the
 * survey number, the exact pin or the papers.
 */
export interface OpenLine {
  id: string;
  purpose: ListingPurpose;
  /** Sold or rented out: its page still opens for 30 days (V3-6). */
  sold: boolean;
  typeId: string | null;
  type: Names | null;
  form: PropertyForm | null;
  city: Names | null;
  area: Names | null;
  bhk: number | null;
  size: number | null;
  unit: AreaUnit | null;
  price: number | null;
  deposit: number | null;
  furnishing: Furnishing | null;
  tenants: Tenant[];
  cover: string | null;
  /** The owner's last "yes, still available" (V3-7). */
  confirmedAt: string | null;
  negotiating: boolean;
  /** This member saved it; it is his own. */
  saved: boolean;
  mine: boolean;
}
/** Somewhere in this circle. */
export interface Near {
  lat: number;
  lng: number;
  metres: number;
}
type Private = 'address' | 'survey' | 'pin' | 'cityId' | 'areaId' | 'areaText';
export interface OpenFull extends OpenLine, Omit<ListingFields, Private | keyof OpenLine> {
  files: ListingFile[];
  near: Near | null;
}

const savedBy = (userId: string) => ({ saved: { where: { userId }, select: { id: true } } }) as const;
/** The two sealed answers do not even leave the database. */
const SEALED = { addressEncrypted: true, surveyEncrypted: true } as const;
export const openLineOf = (userId: string) => ({ omit: SEALED, include: { ...LINE, ...savedBy(userId) } }) as const satisfies Prisma.ListingFindManyArgs;
export const openFullOf = (userId: string) => ({ omit: SEALED, include: { ...FULL, files: { ...FULL.files, where: { ...STILL_THERE, kind: { in: ['PHOTO', 'VIDEO'] } } }, ...savedBy(userId) } }) as const satisfies Prisma.ListingFindManyArgs;
type OpenRow = Omit<ListingRow, keyof typeof SEALED> & { saved: { id: string }[] };

const number = (value: { toString(): string } | null): number | null => (value === null ? null : Number(value));

export function openLine(secret: string, userId: string, row: OpenRow): OpenLine {
  return {
    id: row.id,
    purpose: row.purpose as ListingPurpose,
    sold: row.status === 'SOLD',
    typeId: row.typeId,
    type: row.type && names(row.type),
    form: row.type && ((row.type.form ?? 'OTHER') as PropertyForm),
    city: row.city && names(row.city),
    area: row.area ? names(row.area) : row.areaText ? { en: row.areaText, hi: null, gu: null } : null,
    bhk: row.bhk,
    size: number(row.size),
    unit: row.unit as AreaUnit | null,
    price: number(row.price),
    deposit: number(row.deposit),
    furnishing: row.furnishing as Furnishing | null,
    tenants: row.tenants as Tenant[],
    cover: row.files[0]?.kind === 'PHOTO' ? listingFile(secret, row.files[0]).small : null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    negotiating: row.negotiating,
    saved: row.saved.length > 0,
    mine: row.ownerId === userId,
  };
}

/** About 500 m: the middle of a square of the map, so the real place cannot be read from it. */
const SQUARE = 0.005;
const square = (value: { toString(): string }): number => Number((Math.round(Number(value) / SQUARE) * SQUARE).toFixed(3));

export function openFull(secret: string, userId: string, row: OpenRow, now: Date): OpenFull {
  const all = listingFull(secret, { ...row, addressEncrypted: null, surveyEncrypted: null }, now);
  return {
    ...openLine(secret, userId, row),
    files: row.files.map((file) => ({ ...listingFile(secret, file), name: null })),
    near: row.lat && row.lng ? { lat: square(row.lat), lng: square(row.lng), metres: 500 } : null,
    floor: all.floor,
    floors: all.floors,
    lift: all.lift,
    parking: all.parking,
    maintenance: all.maintenance,
    carpet: all.carpet,
    builtUp: all.builtUp,
    superBuiltUp: all.superBuiltUp,
    facing: all.facing,
    vastu: all.vastu,
    possession: all.possession,
    ownership: all.ownership,
    gated: all.gated,
    amenities: all.amenities,
    school: all.school,
    hospital: all.hospital,
    description: all.description,
    water: all.water,
    road: all.road,
    truck: all.truck,
    power: all.power,
    zone: all.zone,
  };
}
