'use client';

import { cleanText, hasContact, LIMITS, type ListingFields } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { api } from '../../../lib/api';
import { PIN } from '../_admin/MemberRows';
import guide from '../_customer/Guide.module.css';
import { Ask } from './Ask';
import styles from './Property.module.css';
import { type Entry, type Names, nameIn } from './property-types';

/** More areas or cities than this are found by typing: the screen stays short. */
const CHIPS = 8;
interface Placed extends Pick<ListingFields, 'cityId' | 'areaId' | 'areaText'> {
  city: Names | null;
  area: Names | null;
}

/** "Where is it?": the city and the area, tapped or typed. The same for a property and a project. */
export function CityAndArea({ value: listing, set }: { value: Placed; set: (answers: Partial<Pick<ListingFields, 'cityId' | 'areaId' | 'areaText'>>, shown?: Partial<Pick<Placed, 'city' | 'area'>>) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.property;
  const [cities, setCities] = useState<Entry[]>([]);
  const [areas, setAreas] = useState<{ of: string; list: Entry[] }>({ of: '', list: [] });
  const [find, setFind] = useState('');
  const [left, setLeft] = useState(false);
  const cityId = listing.cityId;
  useEffect(() => {
    void api<Entry[]>('/lists/CITY').then((res) => res.ok && setCities(res.data));
  }, []);
  useEffect(() => {
    if (cityId) void api<Entry[]>(`/lists/AREA?of=${cityId}`).then((res) => res.ok && setAreas({ of: cityId, list: res.data }));
  }, [cityId]);
  // Only one city: nothing to choose.
  const only = cities.length === 1 ? cities[0] : undefined;
  // Another city: the area belonged to the old one. The first city takes nothing away (somebody may be typing already).
  const pickCity = (city: Entry) => {
    if (!cityId) set({ cityId: city.id }, { city });
    else if (city.id !== cityId) set({ cityId: city.id, areaId: null, areaText: null }, { city, area: null });
  };
  useEffect(() => {
    if (only && !cityId) pickCity(only);
    // Once, when the cities are there.
  }, [only, cityId]);

  const has = (e: Entry, typed: string) => [e.en, e.hi, e.gu].some((n) => n?.toLowerCase().includes(typed.toLowerCase()));
  const same = (e: Entry, typed: string) => [e.en, e.hi, e.gu].some((n) => n?.toLowerCase() === typed.toLowerCase());
  const typed = listing.areaText ?? (listing.area && listing.areaId ? nameIn(listing.area, locale) : '');
  const list = areas.of === cityId ? areas.list : [];
  const near = list.filter((a) => listing.areaId || !typed || has(a, cleanText(typed))).slice(0, CHIPS);
  const writeArea = (text: string) => {
    const known = list.find((a) => same(a, cleanText(text)));
    if (known) set({ areaId: known.id, areaText: null }, { area: known });
    else set({ areaId: null, areaText: text === '' ? null : text }, { area: text ? { en: text, hi: null, gu: null } : null });
  };
  const chip = (e: Entry, on: boolean, pick: () => void) => (
    <button key={e.id} type="button" aria-pressed={on} className={guide.place} onClick={pick}>
      <Icon path={PIN} size={17} strokeWidth={1.9} />
      {nameIn(e, locale)}
    </button>
  );
  return (
    <>
      <Ask star title={t.q.cityId}>
        {cities.length > CHIPS ? <TextField label={t.findCity} value={find} maxLength={LIMITS.city} autoComplete="off" onChange={(e) => setFind(e.target.value)} /> : null}
        <div role="group" aria-label={t.city} className={styles.picks}>
          {cities
            .filter((c) => c.id === cityId || !find || has(c, cleanText(find)))
            .slice(0, CHIPS)
            .map((c) => chip(c, c.id === cityId, () => pickCity(c)))}
        </div>
      </Ask>
      <Ask star title={t.q.areaId}>
        <TextField
          label={t.area}
          className={styles.bare}
          placeholder={t.areaPh}
          value={typed}
          maxLength={LIMITS.listName}
          autoComplete="off"
          onChange={(e) => writeArea(e.target.value)}
          onBlur={() => setLeft(true)}
          error={hasContact(typed) ? t.noContact : left && !cleanText(typed) ? t.needArea : undefined}
        />
        {near.length > 0 ? (
          <div role="group" aria-label={t.areas} className={styles.picks}>
            {near.map((a) => chip(a, a.id === listing.areaId, () => set({ areaId: a.id, areaText: null }, { area: a })))}
          </div>
        ) : null}
      </Ask>
    </>
  );
}
