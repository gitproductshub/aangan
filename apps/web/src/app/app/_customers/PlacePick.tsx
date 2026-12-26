'use client';

import { LIMITS } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { api } from '../../../lib/api';
import { whatOf } from '../_enquiry/enquiry-types';
import type { OpenLine } from '../_find/find-types';

/** One of the properties that he may show, or another place in his own words. */
export interface Where {
  listingId: string | null;
  place: string;
}
export const NOWHERE: Where = { listingId: null, place: '' };
export const isPlaced = ({ listingId, place }: Where): boolean => listingId !== null || place.trim() !== '';
/** As the server takes it. */
export const placeOf = ({ listingId, place }: Where) => ({ listingId, place: listingId ? null : place.trim() || null });

/** Which property (a visit, a deal): his own Live ones and those that owners gave him; or a place in words. */
export function PlacePick({ label, words, value, also, first = false, onChange }: { label: string; /** Above the box for his own words. */ words: string; value: Where; /** Stands there already, also when it is sold by now. */ also?: OpenLine | null; /** The first one is chosen by itself. */ first?: boolean; onChange: (value: Where, chosen?: OpenLine) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.book;
  const [open, setOpen] = useState<OpenLine[]>([]);
  useEffect(() => {
    void api<OpenLine[]>('/broker/customers/places').then((res) => {
      if (!res.ok) return;
      setOpen(res.data);
      if (first && res.data[0]) onChange({ listingId: res.data[0].id, place: '' }, res.data[0]);
    });
    // Read once: what is chosen never changes by itself afterwards.
  }, []);
  const places = also && !open.some((p) => p.id === also.id) ? [also, ...open] : open;
  const chosen = places.find((p) => p.id === value.listingId);
  return (
    <>
      {places.length > 0 ? (
        <SelectBox
          label={label}
          text={chosen ? whatOf(chosen, messages, locale) : t.otherPlace}
          value={value.listingId ?? ''}
          options={[...places.map((p) => ({ value: p.id, label: whatOf(p, messages, locale) })), { value: '', label: t.otherPlace }]}
          onChange={(id) => onChange({ ...value, listingId: id || null }, places.find((p) => p.id === id))}
        />
      ) : null}
      {value.listingId ? null : <TextField label={words} value={value.place} maxLength={LIMITS.note} autoComplete="off" placeholder={t.placePh} onChange={(e) => onChange({ listingId: null, place: e.target.value })} />}
    </>
  );
}
