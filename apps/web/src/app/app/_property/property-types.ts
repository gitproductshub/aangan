import { LAND } from '../../../lib/page-icons';
import { type AreaUnit, type FileKind, type ListingField, type ListingFields, type ListingKind, type ListingPurpose, type ListingStep, type PropertyForm, TENANTS, type Whose } from '@aangan/validation';
import { fill, type Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { numberText, priceText, rupees } from '../../../lib/money';
import type { AccountRole } from '../../../lib/panel-nav';
import type { BadgeTone } from '../../../components/Chip';

/** Names of an entry of Super Admin's lists. */
export interface Names {
  en: string;
  hi: string | null;
  gu: string | null;
}
export interface Entry extends Names {
  id: string;
  form: PropertyForm | null;
}
/** A photo, the video or a PDF; its links work for an hour or two (apps/api/src/listings/listing-files.ts). */
export interface KeptFile<Kind extends string> {
  id: string;
  kind: Kind;
  url: string;
  /** Only a photo has a small one. */
  small: string | null;
  name: string | null;
  bytes: number;
  width: number | null;
  height: number | null;
  seconds: number | null;
}
export type ListingFile = KeptFile<FileKind>;
/** HIDDEN and EXPIRED come from the dates of a Live one, HELD = Aangan hid it (apps/api/src/listings/listing-life.ts). */
export const LISTING_STATES = ['DRAFT', 'WAITING', 'LIVE', 'HIDDEN', 'EXPIRED', 'HELD', 'REJECTED', 'SOLD'] as const;
export type ListingStatus = (typeof LISTING_STATES)[number];
/** Answers of GET /my-listings and /my-listings/:id (apps/api/src/listings/listing-view.ts). */
export interface ListingLine {
  id: string;
  purpose: ListingPurpose;
  status: ListingStatus;
  /** A draft with everything that is needed: it can be sent. */
  complete: boolean;
  typeId: string | null;
  type: Names | null;
  form: PropertyForm | null;
  city: Names | null;
  area: Names | null;
  bhk: number | null;
  size: number | null;
  unit: AreaUnit | null;
  price: number | null;
  /** The first photo, small. */
  cover: string | null;
  updatedAt: string;
  sentAt: string | null;
  liveUntil: string | null;
  confirmedAt: string | null;
  /** "Offer in talks". */
  negotiating: boolean;
  soldAt: string | null;
  /** A broker keeps it off the website (Phase 5.7). */
  offWebsite?: boolean;
  /** "Still available?" is open; without an answer hidden from `hiddenFrom` on. */
  ask: boolean;
  hiddenFrom: string | null;
  /** The last week, or over: may be renewed. */
  renew: boolean;
  /** Written for somebody else (Phase 3.9): WRITING until it is sent to him, SENT while he reads it, CLOSED = he does not want it any more. */
  helping: { name: string; state: 'WRITING' | 'SENT' | 'CLOSED'; agreementId: string | null } | null;
  /** Put in by this broker: whose it is; only he gets this (Phase 5.2). */
  byBroker: boolean;
  whose: Whose | null;
  ownerName: string | null;
}
/** GET /my-listings/summary. */
export interface MySummary {
  counts: Record<ListingStatus, number>;
  used: number;
  most: number | null;
  ask: ListingLine[];
  renew: ListingLine[];
  /** Not sent yet. */
  drafts: ListingLine[];
  videoMinutes: number;
  /** Of one property, by the plan (Phase 11.1). */
  photos: number;
}
/** Every free place is in use: what is sent now stays a draft. */
export const isFull = (summary: Pick<MySummary, 'used' | 'most'> | null): summary is { used: number; most: number } => summary !== null && summary.most !== null && summary.used >= summary.most;
/** Where a property went after "Send". */
export type Sent = 'WAITING' | 'LIVE';
export interface ListingFull extends ListingLine, Omit<ListingFields, 'unit' | 'whose' | 'ownerName'> {
  step: ListingStep;
  /** Rented out before: with only another rent it goes Live without a new check. */
  again: boolean;
  rejectReason: string | null;
  /** Why Aangan hid it (HELD). */
  heldReason: string | null;
  /** Aangan put it in for him; the day it last put something right. */
  byAangan: boolean;
  correctedAt: string | null;
  files: ListingFile[];
  /** The oldest first; empty as long as the price never changed. An answer about somebody else's property (agreement) has none. */
  prices?: PriceStep[];
}
/** Answer of GET /help-listings/:id: Aangan writes it for a member (Phase 9.7). */
export interface HelpedListing extends ListingFull {
  owner: { id: string; fullName: string; role: AccountRole };
  used: number;
  most: number | null;
  videoMinutes: number;
  photos: number;
}
/** What everybody who may open a property sees of it. */
export type Shown = Pick<ListingFull, 'files' | 'typeId' | 'form' | 'cover' | 'type' | 'bhk' | 'area' | 'city' | 'price' | 'size' | 'unit' | 'purpose' | 'deposit' | 'negotiating' | 'description'> & Partial<ListingFields>;
/** The role of the one who put it up, never who that is. */
export interface Listed {
  by: 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN' | null;
}
export const listerOf = (by: Listed['by'] | undefined) => (by === 'STAFF' || by === 'SUPER_ADMIN' ? 'AANGAN' : (by ?? null));
/** One price of the price history. */
export interface PriceStep {
  price: number;
  at: string;
}
export const photosOf = <Kind extends string>(l: { files: KeptFile<Kind>[] }): KeptFile<Kind>[] => l.files.filter((f) => f.kind === 'PHOTO');

export type Words = Messages['property'];
type Turned = Words['rent'] | Words['farm'];
/** Words that differ, one level deep, over the usual ones; made once per language. */
const turned = new WeakMap<Turned, Words>();
function over(t: Words, other: Turned): Words {
  let words = turned.get(other);
  if (!words) {
    const change = Object.entries(other).map(([key, value]) => {
      const usual = t[key as keyof Words];
      return [key, typeof value === 'object' && typeof usual === 'object' ? { ...usual, ...value } : value];
    });
    words = { ...t, ...Object.fromEntries(change) } as Words;
    turned.set(other, words);
  }
  return words;
}
/** "Rent", "rented" where it is given on rent, and the short way of farm land; else the usual words. */
export function wordsFor(t: Words, { form, purpose }: ListingKind): Words {
  return purpose === 'RENT' ? over(t, t.rent) : form === 'FARM' ? over(t, t.farm) : t;
}

export const nameIn = (e: Names, locale: Locale): string => (locale === 'en' ? e.en : (e[locale] ?? e.en));
export const STATUS_TONE: Record<ListingStatus, BadgeTone> = { DRAFT: 'off', WAITING: 'warn', LIVE: 'ok', HIDDEN: 'warn', EXPIRED: 'off', HELD: 'bad', REJECTED: 'bad', SOLD: 'info' };

export const FORM_ICON: Record<PropertyForm, string> = {
  FLAT: 'M3 21h18M9 8h1M9 12h1M9 16h1M14 8h1M14 12h1M14 16h1M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16',
  HOME: 'M5 12l-2 0l9-9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6',
  SHOP: 'M3 21h18M3 7v1a3 3 0 0 0 6 0V7m0 1a3 3 0 0 0 6 0V7m0 1a3 3 0 0 0 6 0V7H3l2-4h14l2 4M5 21V10.85M19 21V10.85M9 21v-4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v4',
  LAND,
  FARM: 'M12 10a6 6 0 0 0-6-6H3v2a6 6 0 0 0 6 6h3M12 14a6 6 0 0 1 6-6h3v1a6 6 0 0 1-6 6h-3M12 20V10',
  FACTORY: 'M3 21h18M5 21V10l5 3.5V10l5 3.5V6l4 2v13M9 17.5h1M14 17.5h1',
  ESTATE: 'M3 21h18M4 21V8l5-3v16M9 9h7a2 2 0 0 1 2 2v10M13 13h1M13 17h1M20 21v-6',
  OTHER: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 12v.01M9 15v.01M9 18v.01',
};
/** The types Aangan starts with have their own picture; a new one of Super Admin has the one of its kind. */
const TYPE_ICON: Record<string, string> = {
  '101': FORM_ICON.FLAT,
  '102': FORM_ICON.HOME,
  '103': 'M19 21V10M3 10l9-7l9 7M5 21V10M3 21h18M9 21v-7h6v7M9 10h6',
  '104': 'M4 8V6a2 2 0 0 1 2-2h2M4 16v2a2 2 0 0 0 2 2h2M16 4h2a2 2 0 0 1 2 2v2M16 20h2a2 2 0 0 0 2-2v-2M9 12h6M12 9v6',
  '105': FORM_ICON.LAND,
  '106': FORM_ICON.FARM,
  '107': FORM_ICON.SHOP,
  '108': 'M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M12 12v.01M3 13a20 20 0 0 0 18 0',
  '109': FORM_ICON.FACTORY,
  '110': 'M3 21V8l9-4l9 4v13M13 13h4v8H7v-6h6M13 21v-9a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3',
  '111': FORM_ICON.ESTATE,
};
export const typeIcon = (typeId: string | null, form: PropertyForm | null): string => TYPE_ICON[typeId?.startsWith('01992000-0000-7000-8000-0000000001') ? typeId.slice(-3) : ''] ?? FORM_ICON[form ?? 'OTHER'];

/** "3 BHK Flat"; before a type is chosen just "Property". */
export function titleOf(l: Pick<ListingLine, 'type' | 'bhk'>, t: Messages['property'], locale: Locale): string {
  if (!l.type) return t.nothingYet;
  const type = nameIn(l.type, locale);
  return l.bhk ? `${fill(t.bhkOf, { n: l.bhk })} ${type}` : type;
}
/** "3 BHK Flat, Zanzarda Road": what a property is called on its card and its page. */
export const headOf = (l: Pick<ListingLine, 'type' | 'bhk' | 'area'>, messages: Messages, locale: Locale): string => [titleOf(l, messages.property, locale), l.area && nameIn(l.area, locale)].filter(Boolean).join(', ');
/** "Zanzarda Road, Junagadh". */
export const placeOf = (l: Pick<ListingLine, 'area' | 'city'>, locale: Locale): string => [l.area, l.city].flatMap((e) => (e ? [nameIn(e, locale)] : [])).join(', ');
export const sizeText = (n: number, unit: AreaUnit | null, t: Messages['property']): string => (unit ? `${numberText(n)} ${t.units[unit]}` : numberText(n));
/** "₹45 lakh"; on rent "₹12,000 a month". */
export function priceOf(l: Pick<ListingLine, 'price' | 'purpose'>, messages: Messages): string {
  const t = messages.property;
  const rent = l.purpose === 'RENT';
  if (!l.price) return rent ? t.rent.priceOpen : t.priceOpen;
  return rent ? fill(t.aMonth, { p: rupees(l.price) }) : priceText(l.price, messages.money);
}
/** "Deposit ₹50,000", on rent. */
export const depositOf = (l: Pick<ListingFull, 'deposit' | 'purpose'>, t: Words): string | null => (l.purpose === 'RENT' && l.deposit ? fill(t.depositOf, { p: rupees(l.deposit) }) : null);
/** "₹3,600 / sq ft". */
export const rateText = (l: Pick<ListingLine, 'price' | 'size' | 'unit' | 'purpose'>, t: Messages['property']): string | null =>
  l.price && l.size && l.unit && l.purpose === 'SELL' ? fill(t.rate, { p: rupees(l.price / l.size), u: t.units[l.unit] }) : null;

/** "Last confirmed 3 days ago" (V3-7). */
export function confirmedText(at: string, t: Words): string {
  const days = Math.floor((Date.now() - Date.parse(at)) / 86_400_000);
  return days <= 0 ? t.confirmed.today : days === 1 ? t.confirmed.one : fill(t.confirmed.days, { n: days });
}

/** Every answer as "label, value", in the order of the steps; what was not answered is left out. */
export function factsOf(l: Partial<ListingFields>, asked: readonly ListingField[], t: Messages['property']): { field: ListingField; label: string; value: string }[] {
  const size = (n: number | null | undefined) => (n ? sizeText(n, l.unit ?? null, t) : null);
  const yes = (v: boolean | null | undefined) => (v === null || v === undefined ? null : v ? t.yes : t.no);
  const value: Partial<Record<ListingField, string | null>> = {
    size: size(l.size),
    bhk: l.bhk ? fill(t.bhkOf, { n: l.bhk }) : null,
    floor: l.floor === null || l.floor === undefined ? null : l.floor === 0 ? t.ground : String(l.floor),
    floors: l.floors === null || l.floors === undefined ? null : String(l.floors),
    lift: yes(l.lift),
    parking: l.parking === null || l.parking === undefined ? null : l.parking === 0 ? t.no : String(l.parking),
    maintenance: l.maintenance === null || l.maintenance === undefined ? null : l.maintenance === 0 ? t.no : fill(t.aMonth, { p: rupees(l.maintenance) }),
    carpet: size(l.carpet),
    builtUp: size(l.builtUp),
    superBuiltUp: size(l.superBuiltUp),
    facing: l.facing ? t.facings[l.facing] : null,
    vastu: yes(l.vastu),
    possession: l.possession ? t.possessions[l.possession] : null,
    ownership: l.ownership ? t.ownerships[l.ownership] : null,
    gated: yes(l.gated),
    amenities: l.amenities?.length ? l.amenities.map((a) => t.amenity[a]).join(', ') : null,
    school: l.school ?? null,
    hospital: l.hospital ?? null,
    tenants: l.tenants?.length ? TENANTS.filter((who) => l.tenants?.includes(who)).map((who) => t.tenant[who]).join(', ') : null,
    furnishing: l.furnishing ? t.furnishings[l.furnishing] : null,
    survey: l.survey ?? null,
    water: l.water?.length ? l.water.map((w) => t.waters[w]).join(', ') : null,
    road: yes(l.road),
    truck: yes(l.truck),
    power: l.power === null || l.power === undefined ? null : l.power === 0 ? t.no : fill(t.powerOf, { n: numberText(l.power) }),
    zone: l.zone ? t.zones[l.zone] : null,
  };
  return asked.flatMap((field) => (value[field] ? [{ field, label: t.fields[field], value: value[field] }] : []));
}
