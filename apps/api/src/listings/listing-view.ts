import { type AreaUnit, floorsFit, type ListingFields, listingMissing, type ListingPurpose, type ListingStep, type PropertyForm } from '@aangan/validation';
import { decryptText } from '../common/crypto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type ListingFile, listingFile, STILL_THERE } from './listing-files.js';
import { asksNow, hiddenFrom, type ListingState, mayRenew, stateOf } from './listing-life.js';

/** Names of an entry of Super Admin's lists; the English one is shown where a language is missing. */
export interface Names {
  en: string;
  hi: string | null;
  gu: string | null;
}
export interface ListingLine {
  id: string;
  purpose: ListingPurpose;
  /** How it stands now, also when only a date passed (listing-life.ts). */
  status: ListingState;
  /** Everything needed is answered: a draft can be sent. */
  complete: boolean;
  typeId: string | null;
  type: Names | null;
  form: PropertyForm | null;
  city: Names | null;
  /** From the list, or as the member wrote it. */
  area: Names | null;
  bhk: number | null;
  size: number | null;
  unit: AreaUnit | null;
  price: number | null;
  /** The first photo, small: a link that works for an hour or two. */
  cover: string | null;
  updatedAt: string;
  sentAt: string | null;
  /** Live: until when, the owner's last "still available", and "offer under negotiation". */
  liveUntil: string | null;
  confirmedAt: string | null;
  negotiating: boolean;
  soldAt: string | null;
  /** "Still available?" is asked now, and when it is hidden without an answer. */
  ask: boolean;
  hiddenFrom: string | null;
  /** It ends in a week or is over: "Renew". */
  renew: boolean;
  /** A draft that this member writes for its owner (P5 "Add a property for me"; Phase 3.9). */
  helping: Helping | null;
}
interface Helping {
  /** Whose property it is. */
  name: string;
  /** SENT = he reads it now, nothing can be changed; CLOSED = he does not ask any more. */
  state: 'WRITING' | 'SENT' | 'CLOSED';
  agreementId: string | null;
}
export interface ListingFull extends ListingLine, ListingFields {
  step: ListingStep;
  /** It was rented out and is a draft now: unchanged (but for the rent) it goes Live without a new check. */
  again: boolean;
  /** Why Aangan refused it. */
  rejectReason: string | null;
  files: ListingFile[];
}

const NAMES = { select: { nameEn: true, nameHi: true, nameGu: true } } as const;
const HELPER = { select: { ownerName: true, closedAt: true, agreement: { select: { id: true, status: true, answerBy: true } } } } as const;
const ENTRIES = { type: { select: { ...NAMES.select, form: true } }, city: NAMES, area: NAMES, helper: HELPER } as const satisfies Prisma.ListingInclude;
/** With the cover, or with everything that was added. */
export const LINE = { ...ENTRIES, files: { where: { ...STILL_THERE, kind: 'PHOTO' }, orderBy: { position: 'asc' }, take: 1 } } as const satisfies Prisma.ListingInclude;
export const FULL = { ...ENTRIES, files: { where: STILL_THERE, orderBy: { position: 'asc' } } } as const satisfies Prisma.ListingInclude;
export type ListingRow = Prisma.ListingGetPayload<{ include: typeof FULL }>;

const number = (value: { toString(): string } | null): number | null => (value === null ? null : Number(value));
export const names = (e: { nameEn: string; nameHi: string | null; nameGu: string | null }): Names => ({ en: e.nameEn, hi: e.nameHi, gu: e.nameGu });
const formOf = (row: ListingRow): PropertyForm => (row.type?.form ?? 'OTHER') as PropertyForm;

/** All needed answers are there; the names of the columns are the names of the answers. */
export function isComplete(row: ListingRow): boolean {
  const answers = row as unknown as ListingFields;
  return listingMissing({ ...answers, form: formOf(row), purpose: row.purpose as ListingPurpose }).length === 0 && floorsFit(answers);
}

function helping({ helper }: ListingRow, now: Date): Helping | null {
  if (!helper) return null;
  const waits = helper.agreement?.status === 'PENDING' && !!helper.agreement.answerBy && helper.agreement.answerBy > now;
  return { name: helper.ownerName, state: waits ? 'SENT' : helper.closedAt ? 'CLOSED' : 'WRITING', agreementId: helper.agreement?.id ?? null };
}

export function listingLine(secret: string, row: ListingRow, now: Date): ListingLine {
  return {
    id: row.id,
    purpose: row.purpose as ListingPurpose,
    status: stateOf(row, now),
    complete: isComplete(row),
    typeId: row.typeId,
    type: row.type && names(row.type),
    form: row.type && formOf(row),
    city: row.city && names(row.city),
    area: row.area ? names(row.area) : row.areaText ? { en: row.areaText, hi: null, gu: null } : null,
    bhk: row.bhk,
    size: number(row.size),
    unit: row.unit as AreaUnit | null,
    price: number(row.price),
    cover: row.files[0]?.kind === 'PHOTO' ? listingFile(secret, row.files[0]).small : null,
    updatedAt: row.updatedAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
    liveUntil: row.liveUntil?.toISOString() ?? null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    negotiating: row.negotiating,
    soldAt: row.soldAt?.toISOString() ?? null,
    ask: asksNow(row, now),
    hiddenFrom: row.status === 'LIVE' && row.confirmedAt ? hiddenFrom(row.confirmedAt).toISOString() : null,
    renew: mayRenew(row, now),
    helping: helping(row, now),
  };
}

export function listingFull(secret: string, row: ListingRow, now: Date): ListingFull {
  return {
    ...listingLine(secret, row, now),
    files: row.files.map((file) => listingFile(secret, file)),
    pin: row.lat && row.lng ? { lat: Number(row.lat), lng: Number(row.lng) } : null,
    step: row.step as ListingStep,
    again: row.status === 'DRAFT' && row.approvedLook !== null,
    rejectReason: row.rejectReason,
    cityId: row.cityId,
    areaId: row.areaId,
    areaText: row.areaText,
    address: row.addressEncrypted ? decryptText(secret, 'listing-address', row.addressEncrypted) : null,
    floor: row.floor,
    floors: row.floors,
    lift: row.lift,
    parking: row.parking,
    maintenance: number(row.maintenance),
    carpet: number(row.carpet),
    builtUp: number(row.builtUp),
    superBuiltUp: number(row.superBuiltUp),
    facing: row.facing as ListingFields['facing'],
    vastu: row.vastu,
    possession: row.possession as ListingFields['possession'],
    ownership: row.ownership as ListingFields['ownership'],
    gated: row.gated,
    amenities: row.amenities as ListingFields['amenities'],
    school: row.school,
    hospital: row.hospital,
    description: row.description,
    deposit: number(row.deposit),
    tenants: row.tenants as ListingFields['tenants'],
    furnishing: row.furnishing as ListingFields['furnishing'],
    survey: row.surveyEncrypted ? decryptText(secret, 'listing-survey', row.surveyEncrypted) : null,
    water: row.water as ListingFields['water'],
    road: row.road,
    truck: row.truck,
    power: row.power,
    zone: row.zone as ListingFields['zone'],
  };
}
