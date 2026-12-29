import { LISTING_FIELDS, type ListingField, type ListingFields, listingAnswerOk, type ListingPurpose, type ListingStep } from '@aangan/validation';
import { useCallback } from 'react';
import type { ListingFile, ListingFull } from './property-types';
import { useSaved } from './useSaved';

type Waiting = Partial<ListingFields> & { step?: ListingStep; purpose?: ListingPurpose };
const fit = (body: Waiting): Waiting => Object.fromEntries(Object.entries(body).filter(([key, value]) => !LISTING_FIELDS.includes(key as ListingField) || listingAnswerOk(key as ListingField, value)));

/** A property that is being written; `base`: whose way of writing it (his own, or Aangan's for him). */
export function useDraft<Full extends ListingFull>(base: string) {
  const { one: listing, setOne, ...rest } = useSaved<Full, Waiting>(base, fit);
  /** Files are saved by their own requests; only what is shown changes here. */
  const setFiles = useCallback((next: (files: ListingFile[]) => ListingFile[]) => setOne((l) => (l ? { ...l, files: next(l.files) } : l)), [setOne]);
  return { listing, ...rest, setFiles };
}
