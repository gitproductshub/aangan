import type { AreaUnit, ContactKind, ListingPurpose, PropertyForm } from '@aangan/validation';
import type { Looked, TileLine } from '../../../components/property/property-look';
import type { Messages } from '../../../i18n/en';
import type { ListingFile, ListingStatus, Names } from '../_property/property-types';

/** Answers of GET /broker/diary (apps/api/src/broker/diary). */
export interface ContactLine {
  id: string;
  kind: ContactKind;
  name: string;
  phone: string | null;
  at: string;
}
export interface PrivateLine {
  id: string;
  purpose: ListingPurpose;
  typeId: string;
  type: Names;
  form: PropertyForm;
  place: string;
  price: number | null;
  size: number | null;
  unit: AreaUnit | null;
  bhk: number | null;
  cover: string | null;
  at: string;
}
export interface DiaryNote {
  id: string;
  text: string;
  remindAt: string | null;
  doneAt: string | null;
  contact: { id: string; name: string } | null;
  property: Pick<PrivateLine, 'id' | 'place' | 'bhk' | 'type'> | null;
  at: string;
}
export interface ContactFull extends ContactLine {
  notes: DiaryNote[];
  properties: PrivateLine[];
}
export interface PrivateFull extends PrivateLine {
  address: string | null;
  note: string | null;
  owner: ContactLine | null;
  photos: { id: string; url: string; small: string }[];
  notes: DiaryNote[];
  /** What he made of it on Aangan (Phase 5.7). */
  listing: { id: string; status: ListingStatus } | null;
}
export interface DiaryFile {
  id: string;
  kind: 'PHOTO' | 'PDF';
  name: string | null;
  url: string;
  small: string | null;
  bytes: number;
  at: string;
}

/** He writes the part of the town in his own words: the same in every language. */
export const inWords = (place: string): Names => ({ en: place, hi: null, gu: null });
/** On the short card and the page that every property has (owner rule 26/12/2026). */
export const tileOf = ({ place, ...line }: PrivateLine): TileLine => ({ ...line, area: inWords(place), city: null });
const photoOf = ({ id, url, small }: PrivateFull['photos'][number]): ListingFile => ({ id, url, small, kind: 'PHOTO', name: null, bytes: 0, width: null, height: null, seconds: null });
export function lookOf({ place, note, photos, id, purpose, typeId, type, form, price, size, unit, bhk }: PrivateFull): Looked {
  return { id, purpose, typeId, type, form, price, size, unit, bhk, area: inWords(place), city: null, files: photos.map(photoOf), description: note, deposit: null, negotiating: false, confirmedAt: null };
}
/** The photos of his files, to look at one after the other. */
export const pictureOf = ({ id, url, small, name, bytes }: DiaryFile): ListingFile => ({ id, url, small, name, bytes, kind: 'PHOTO', width: null, height: null, seconds: null });

export const phoneText = (phone: string): string => `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`;

export function diaryWrong(code: string | undefined, t: Messages['diary']['wrong']): string {
  switch (code) {
    case 'DIARY_GONE':
      return t.GONE;
    case 'DIARY_FULL':
      return t.FULL;
    case 'LIST_ENTRY_GONE':
    case 'LISTING_NOT_ON_RENT':
      return t.TYPE;
    default:
      return t.FAIL;
  }
}
