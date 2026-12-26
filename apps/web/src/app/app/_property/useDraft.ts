import { LISTING_FIELDS, type ListingField, type ListingFields, listingAnswerOk, type ListingPurpose, type ListingStep } from '@aangan/validation';
import { useCallback } from 'react';
import type { ListingFile, ListingFull } from './property-types';
import { useSaved } from './useSaved';

type Waiting = Partial<ListingFields> & { step?: ListingStep; purpose?: ListingPurpose };
const fit = (body: Waiting): Waiting => Object.fromEntries(Object.entries(body).filter(([key, value]) => !LISTING_FIELDS.includes(key as ListingField) || listingAnswerOk(key as ListingField, value)));

/** A property that is being written. */
export function useDraft(id: string) {
  const { one: listing, setOne, ...rest } = useSaved<ListingFull, Waiting>(`/my-listings/${id}`, fit);
  /** Files are saved by their own requests; only what is shown changes here. */
  const setFiles = useCallback((next: (files: ListingFile[]) => ListingFile[]) => setOne((l) => (l ? { ...l, files: next(l.files) } : l)), [setOne]);
  return { listing, ...rest, setFiles };
}
