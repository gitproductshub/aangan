import type { AreaUnit, Furnishing, ListingFields, ListingPurpose, PropertyForm, Tenant } from '@aangan/validation';
import type { Prisma } from '../generated/prisma/client.js';
import { fileLink } from '../files/file-links.js';
import { type ListingFile, listingFile, STILL_THERE } from './listing-files.js';
import { FULL, LINE, type ListingRow, listingFull, type Names, names } from './listing-view.js';

/**
 * A property as somebody who looks for one sees it (V3-3; Phase 3.6). Named field by field: never the owner, the full address, the
 * survey number, the exact pin, the pincode or the papers, and nothing a broker wrote about its owner.
 */
export interface OpenLine extends PublicLine {
  /** This member saved it; it is his own. */
  saved: boolean;
  mine: boolean;
  /** "Near me": so many km from there, about. */
  away?: number;
}
/** What everybody may know of an open property, also without a login (Part 4): nothing here says who the member is. */
export interface PublicLine {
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
}
/** Somewhere in this circle: all that others learn about the place. */
export interface Near {
  lat: number;
  lng: number;
  metres: number;
}
type Private = 'pincode' | 'whose' | 'ownerName' | 'ownerPhone' | 'address' | 'survey' | 'pin' | 'cityId' | 'areaId' | 'areaText';
interface Answers extends Omit<ListingFields, Private | keyof PublicLine> {
  files: ListingFile[];
  near: Near | null;
}
export interface OpenFull extends OpenLine, Answers {}
/** One property without a login (Phase 4.4). */
export interface PublicFull extends PublicLine, Answers {}

const savedBy = (userId: string) => ({ saved: { where: { userId }, select: { id: true } } }) as const;
/** The two sealed answers do not even leave the database. */
const SEALED = { addressEncrypted: true, surveyEncrypted: true } as const;
export const openLineOf = (userId: string) => ({ omit: SEALED, include: { ...LINE, ...savedBy(userId) } }) as const satisfies Prisma.ListingFindManyArgs;
const SHOWN = { ...FULL, files: { ...FULL.files, where: { ...STILL_THERE, kind: { in: ['PHOTO', 'VIDEO'] } } } } as const satisfies Prisma.ListingInclude;
export const openFullOf = (userId: string) => ({ omit: SEALED, include: { ...SHOWN, ...savedBy(userId) } }) as const satisfies Prisma.ListingFindManyArgs;
export const PUBLIC_FULL = { omit: SEALED, include: SHOWN } as const satisfies Prisma.ListingFindManyArgs;
type FullRow = Omit<ListingRow, keyof typeof SEALED>;
type OpenRow = FullRow & { saved: { id: string }[] };

const number = (value: { toString(): string } | null): number | null => (value === null ? null : Number(value));

/** The columns of it. */
export const PUBLIC_LINE = {
  id: true, purpose: true, status: true, typeId: true, areaText: true, bhk: true, size: true, unit: true, price: true, deposit: true, furnishing: true, tenants: true, confirmedAt: true, negotiating: true,
  type: { select: LINE.type.select }, city: { select: LINE.city.select }, area: { select: LINE.area.select }, files: { where: LINE.files.where, orderBy: LINE.files.orderBy, take: 1, select: { id: true, kind: true } },
} as const satisfies Prisma.ListingSelect;
export type PublicRow = Prisma.ListingGetPayload<{ select: typeof PUBLIC_LINE }>;

export function publicLine(secret: string, row: PublicRow): PublicLine {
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
    cover: row.files[0]?.kind === 'PHOTO' ? fileLink(secret, row.files[0].id, 'small') : null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    negotiating: row.negotiating,
  };
}

export function openLine(secret: string, userId: string, row: OpenRow, from?: Place): OpenLine {
  return {
    ...publicLine(secret, row),
    saved: row.saved.length > 0,
    mine: row.ownerId === userId,
    ...(from && row.lat && row.lng ? { away: kmBetween(from, { lat: square(row.lat), lng: square(row.lng) }) } : {}),
  };
}

/** About 500 m: the middle of a square of the map, so the real place cannot be read from it. */
export const SQUARE = 0.005;
const square = (value: { toString(): string }): number => Number((Math.round(Number(value) / SQUARE) * SQUARE).toFixed(3));

interface Place {
  lat: number;
  lng: number;
}
/** Km of one degree: north to south, and east to west so far from the equator. Good enough for some km. */
export const DEGREE_KM = 111.2;
export const lngKm = (lat: number): number => DEGREE_KM * Math.cos((lat * Math.PI) / 180);
/** One decimal; the square is not more exact. */
const kmBetween = (a: Place, b: Place): number => Math.round(Math.hypot((a.lat - b.lat) * DEGREE_KM, (a.lng - b.lng) * lngKm(a.lat)) * 10) / 10;

export const nearOf = ({ lat, lng }: Pick<OpenRow, 'lat' | 'lng'>): Near | null => (lat && lng ? { lat: square(lat), lng: square(lng), metres: 500 } : null);

export const openFull = (secret: string, userId: string, row: OpenRow, now: Date): OpenFull => ({ ...openLine(secret, userId, row), ...answers(secret, row, now) });

/** His own words hold no number, email or link: nobody can write one there (`hasContact`). */
export const publicFull = (secret: string, row: FullRow, now: Date): PublicFull => ({ ...publicLine(secret, row), ...answers(secret, row, now) });

function answers(secret: string, row: FullRow, now: Date): Answers {
  const all = listingFull(secret, { ...row, addressEncrypted: null, surveyEncrypted: null }, now);
  return {
    files: row.files.map((file) => ({ ...listingFile(secret, file), name: null })),
    near: nearOf(row),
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
