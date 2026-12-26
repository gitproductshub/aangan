import type { AreaUnit, ContactKind, ListingPurpose, PropertyForm } from '@aangan/validation';
import { searchKeys } from '../../common/search-keys.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { type Names, names } from '../../listings/listing-view.js';
import { openWords, sealWords } from '../broker-book.js';

export interface ContactInput {
  kind: ContactKind;
  name: string;
  phone: string | null;
}
export interface ContactLine extends ContactInput {
  id: string;
  at: string;
}
/** What he writes about a property he keeps for himself; all of it stands encrypted in one piece. */
export interface PropertyDetails {
  /** The part of the town, as he says it. */
  place: string;
  address: string | null;
  price: number | null;
  size: number | null;
  unit: AreaUnit | null;
  bhk: number | null;
  note: string | null;
}
export interface PropertyInput extends PropertyDetails {
  purpose: ListingPurpose;
  typeId: string;
  /** Whose it is: one of his contacts, or a new one. */
  contactId: string | null;
  owner: { name: string; phone: string | null } | null;
}
export interface PropertyLine extends Omit<PropertyDetails, 'address' | 'note'> {
  id: string;
  purpose: ListingPurpose;
  typeId: string;
  type: Names;
  form: PropertyForm;
  /** The first photo, small. */
  cover: string | null;
  at: string;
}
export interface DiaryNote {
  id: string;
  text: string;
  remindAt: string | null;
  doneAt: string | null;
  contact: { id: string; name: string } | null;
  property: Pick<PropertyLine, 'id' | 'place' | 'bhk' | 'type'> | null;
  at: string;
}

/** The database shows only his own; here once more, and without what he deleted. */
export const own = (brokerId: string) => ({ brokerId, deletedAt: null });
/** A file is opened with his login, never with a link that works for whoever has it. */
export const diaryFile = (id: string, size: 'big' | 'small' | 'file'): string => `/api/v1/broker/diary/files/${id}/${size}`;

export const sealedContact = (secret: string, { kind, name, phone }: ContactInput) => ({ kind, nameEncrypted: sealWords(secret, name), phoneEncrypted: phone && sealWords(secret, phone), searchKeys: searchKeys(secret, name, phone) });
type ContactRow = Prisma.BrokerContactGetPayload<object>;
export const contactLine = (secret: string, row: ContactRow): ContactLine => ({
  id: row.id,
  kind: row.kind as ContactKind,
  name: openWords(secret, row.nameEncrypted) ?? '',
  phone: openWords(secret, row.phoneEncrypted),
  at: row.createdAt.toISOString(),
});

export const sealedProperty = (secret: string, { purpose, typeId, place, address, price, size, unit, bhk, note }: Omit<PropertyInput, 'contactId' | 'owner'>) => {
  const details: PropertyDetails = { place, address, price, size, unit, bhk, note };
  return { purpose, typeId, detailsEncrypted: sealWords(secret, JSON.stringify(details)), searchKeys: searchKeys(secret, `${place} ${address ?? ''}`, null) };
};
const EMPTY: PropertyDetails = { place: '', address: null, price: null, size: null, unit: null, bhk: null, note: null };
export function openDetails(secret: string, sealed: string): PropertyDetails {
  const text = openWords(secret, sealed);
  return text === null ? EMPTY : { ...EMPTY, ...(JSON.parse(text) as PropertyDetails) };
}
export const OF_PROPERTY = { type: true, files: { where: { kind: 'PHOTO', deletedAt: null }, orderBy: { id: 'asc' }, take: 1, select: { id: true } } } as const satisfies Prisma.BrokerPropertyInclude;
export type PropertyRow = Prisma.BrokerPropertyGetPayload<{ include: typeof OF_PROPERTY }>;
export function propertyLine(secret: string, row: PropertyRow): PropertyLine {
  const { place, price, size, unit, bhk } = openDetails(secret, row.detailsEncrypted);
  const [cover] = row.files;
  return { id: row.id, purpose: row.purpose as ListingPurpose, typeId: row.typeId, type: names(row.type), form: (row.type.form ?? 'OTHER') as PropertyForm, place, price, size, unit, bhk, cover: cover ? diaryFile(cover.id, 'small') : null, at: row.createdAt.toISOString() };
}

export const OF_NOTE = { contact: { select: { id: true, nameEncrypted: true, deletedAt: true } }, property: { include: { type: true } } } as const satisfies Prisma.BrokerNoteInclude;
type NoteRow = Prisma.BrokerNoteGetPayload<{ include: typeof OF_NOTE }>;
export function noteLine(secret: string, row: NoteRow): DiaryNote {
  const { contact, property } = row;
  const details = property && !property.deletedAt ? openDetails(secret, property.detailsEncrypted) : null;
  return {
    id: row.id,
    text: openWords(secret, row.textEncrypted) ?? '',
    remindAt: row.remindAt?.toISOString() ?? null,
    doneAt: row.doneAt?.toISOString() ?? null,
    contact: contact && !contact.deletedAt ? { id: contact.id, name: openWords(secret, contact.nameEncrypted) ?? '' } : null,
    property: property && details ? { id: property.id, place: details.place, bhk: details.bhk, type: names(property.type) } : null,
    at: row.createdAt.toISOString(),
  };
}
/** Notes of a contact or a property that he deleted are not there either. */
export const NOTE_THERE = { AND: [{ OR: [{ contactId: null }, { contact: { deletedAt: null } }] }, { OR: [{ propertyId: null }, { property: { deletedAt: null } }] }] } satisfies Prisma.BrokerNoteWhereInput;
