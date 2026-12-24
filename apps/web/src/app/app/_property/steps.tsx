'use client';

import {
  AMENITIES,
  type Amenity,
  AREA_UNITS,
  cleanText,
  FACINGS,
  FILE_KINDS,
  floorsFit,
  hasContact,
  LIMITS,
  LISTING_DETAILS,
  LISTING_MORE,
  type ListingField,
  type ListingFields,
  listingAnswerOk,
  type ListingStep,
  MOST_BHK,
  OWNERSHIPS,
  POSSESSIONS,
} from '@aangan/validation';
import { useEffect, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { rupees } from '../../../lib/money';
import { PIN } from '../_admin/MemberRows';
import guide from '../_customer/Guide.module.css';
import { NumberField, Pick, PickBox } from './fields';
import { PinBox } from './PinBox';
import styles from './Property.module.css';
import { type Entry, factsOf, type ListingFull, nameIn, placeOf, priceOf, rateText, titleOf } from './property-types';

export interface StepProps {
  listing: ListingFull;
  /** The answers; `shown` = what the preview shows meanwhile (names of a city, an area). */
  set: (answers: Partial<ListingFields>, shown?: Partial<ListingFull>) => void;
}
/** More areas or cities than this are found by typing: the screen stays short. */
const CHIPS = 8;
/** What is written in these fields is right. */
export const answersOk = (listing: ListingFull, fields: readonly ListingField[]): boolean => fields.every((f) => listingAnswerOk(f, listing[f])) && (!fields.includes('floor') || floorsFit(listing));

export function PlaceStep({ listing, set }: StepProps) {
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
    <div className={styles.fields}>
      <div>
        <p className={styles.pickLabel}>{t.city}</p>
        {cities.length > CHIPS ? <TextField label={t.findCity} value={find} maxLength={LIMITS.city} autoComplete="off" onChange={(e) => setFind(e.target.value)} className={styles.find} /> : null}
        <div role="group" aria-label={t.city} className={styles.picks}>
          {cities
            .filter((c) => c.id === cityId || !find || has(c, cleanText(find)))
            .slice(0, CHIPS)
            .map((c) => chip(c, c.id === cityId, () => pickCity(c)))}
        </div>
      </div>
      <div>
        <TextField
          label={t.area}
          placeholder={t.areaPh}
          value={typed}
          maxLength={LIMITS.listName}
          autoComplete="off"
          onChange={(e) => writeArea(e.target.value)}
          onBlur={() => setLeft(true)}
          error={hasContact(typed) ? t.noContact : left && !cleanText(typed) ? t.needArea : undefined}
        />
        {near.length > 0 ? (
          <div role="group" aria-label={t.areas} className={`${styles.picks} ${styles.under}`}>
            {near.map((a) => chip(a, a.id === listing.areaId, () => set({ areaId: a.id, areaText: null }, { area: a })))}
          </div>
        ) : null}
      </div>
      <TextArea label={t.address} rows={2} style={{ minHeight: 80 }} value={listing.address ?? ''} maxLength={LIMITS.address} autoComplete="off" help={t.addressHelp} onChange={(e) => set({ address: e.target.value || null })} />
      <PinBox pin={listing.pin} city={listing.city?.en ?? null} onChange={(pin) => set({ pin })} />
    </div>
  );
}

export function PriceStep({ listing, set }: StepProps) {
  const { messages } = usePreferences();
  const t = messages.property;
  const rate = rateText(listing, t);
  const priceOk = listing.price !== null && listingAnswerOk('price', listing.price);
  return (
    <div className={styles.fields}>
      <NumberField label={t.fields.size} value={listing.size} decimals digits={8} onChange={(size) => set({ size })} error={listing.size && listingAnswerOk('size', listing.size) ? undefined : t.needSize} />
      <Pick label={t.unit} value={listing.unit} options={AREA_UNITS.map((u) => ({ value: u, label: t.units[u] }))} onChange={(unit) => unit && set({ unit })} />
      <NumberField
        label={t.price}
        prefix="₹"
        value={listing.price}
        digits={10}
        onChange={(price) => set({ price })}
        help={priceOk ? [priceOf(listing, messages), rate].filter(Boolean).join('  ·  ') : t.priceHelp}
        error={priceOk ? undefined : t.needPrice}
      />
    </div>
  );
}

export function DetailsStep({ listing, set }: StepProps) {
  const { messages } = usePreferences();
  const t = messages.property;
  const asked = LISTING_DETAILS[listing.form ?? 'OTHER'];
  const whole = (field: 'floor' | 'floors' | 'parking' | 'maintenance', digits: number, more: { help?: string; error?: string; prefix?: string } = {}) =>
    asked.includes(field) ? (
      <NumberField key={field} label={t.fields[field]} digits={digits} value={listing[field]} onChange={(v) => set({ [field]: v })} {...more} error={more.error ?? (listingAnswerOk(field, listing[field]) ? undefined : fill(t.atMost, { n: LIMITS.parking }))} />
    ) : null;
  const size = (field: 'carpet' | 'builtUp' | 'superBuiltUp') => (asked.includes(field) ? <NumberField key={field} label={t.fields[field]} decimals digits={8} value={listing[field]} onChange={(v) => set({ [field]: v })} error={listingAnswerOk(field, listing[field]) ? undefined : t.needSize} /> : null);
  return (
    <div className={styles.fields}>
      {asked.includes('bhk') ? <Pick label={t.fields.bhk} value={listing.bhk} options={Array.from({ length: MOST_BHK }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} onChange={(bhk) => set({ bhk })} /> : null}
      <div className={styles.pair}>
        {whole('floor', 2, { help: t.floorHelp, error: floorsFit(listing) ? undefined : t.floorHigh })}
        {whole('floors', 2)}
        {whole('parking', 2, { help: t.parkingHelp })}
        {whole('maintenance', 7, { prefix: '₹', help: t.monthly })}
      </div>
      {asked.includes('lift') ? <YesNo field="lift" listing={listing} set={set} /> : null}
      <div>
        <p className={styles.pickLabel}>{t.sizes}</p>
        <p className={styles.hint}>{listing.unit ? fill(t.sizesHelp, { u: t.units[listing.unit] }) : null}</p>
        <div className={`${styles.pair} ${styles.three} ${styles.under}`}>
          {size('carpet')}
          {size('builtUp')}
          {size('superBuiltUp')}
        </div>
      </div>
    </div>
  );
}
function YesNo({ field, listing, set }: StepProps & { field: 'lift' | 'vastu' | 'gated' }) {
  const t = usePreferences().messages.property;
  return (
    <Pick
      label={t.fields[field]}
      value={listing[field]}
      options={[
        { value: true, label: t.yes },
        { value: false, label: t.no },
      ]}
      onChange={(v) => set({ [field]: v })}
    />
  );
}

export function MoreStep({ listing, set }: StepProps) {
  const t = usePreferences().messages.property;
  const asked = LISTING_MORE[listing.form ?? 'OTHER'];
  const toggle = (a: Amenity) => set({ amenities: AMENITIES.filter((x) => (x === a) !== listing.amenities.includes(x)) });
  const near = (field: 'school' | 'hospital') =>
    asked.includes(field) ? (
      <TextField key={field} label={t.fields[field]} placeholder={t.nearPh[field]} value={listing[field] ?? ''} maxLength={LIMITS.nearby} autoComplete="off" onChange={(e) => set({ [field]: e.target.value || null })} error={hasContact(listing[field]) ? t.noContact : undefined} />
    ) : null;
  return (
    <div className={styles.fields}>
      <Pick label={t.fields.facing} value={listing.facing} options={FACINGS.map((f) => ({ value: f, label: t.facings[f] }))} onChange={(facing) => set({ facing })} />
      {asked.includes('possession') ? <Pick label={t.fields.possession} value={listing.possession} options={POSSESSIONS.map((p) => ({ value: p, label: t.possessions[p] }))} onChange={(possession) => set({ possession })} /> : null}
      <Pick label={t.fields.ownership} value={listing.ownership} options={OWNERSHIPS.map((o) => ({ value: o, label: t.ownerships[o] }))} onChange={(ownership) => set({ ownership })} />
      <div className={styles.pair}>
        {asked.includes('vastu') ? <YesNo field="vastu" listing={listing} set={set} /> : null}
        {asked.includes('gated') ? <YesNo field="gated" listing={listing} set={set} /> : null}
      </div>
      {asked.includes('amenities') ? (
        <PickBox label={t.fields.amenities}>
          {AMENITIES.map((a) => (
            <button key={a} type="button" aria-pressed={listing.amenities.includes(a)} className={styles.pick} onClick={() => toggle(a)}>
              {t.amenity[a]}
            </button>
          ))}
        </PickBox>
      ) : null}
      <div className={styles.pair}>
        {near('school')}
        {near('hospital')}
      </div>
    </div>
  );
}

/** Last step: the description, and once more everything, each part with "Change". */
export function WordsStep({ listing, set, onGo }: StepProps & { onGo: (step: ListingStep) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.property;
  const form = listing.form ?? 'OTHER';
  const text = (fields: readonly ListingField[]) => factsOf(listing, fields, t).map((f) => `${f.label}: ${f.value}`);
  const parts = [
    { step: 'type', lines: [titleOf({ ...listing, bhk: null }, t, locale)] },
    { step: 'place', lines: [placeOf(listing, locale), listing.address ?? '', listing.pin ? t.map.title : ''] },
    { step: 'price', lines: [listing.price ? rupees(listing.price) : '', ...text(['size'])] },
    ...(LISTING_DETAILS[form].length > 0 ? [{ step: 'details', lines: text(LISTING_DETAILS[form]) } as const] : []),
    { step: 'more', lines: text(LISTING_MORE[form]) },
    { step: 'media', lines: FILE_KINDS.map((kind) => ({ kind, n: listing.files.filter((f) => f.kind === kind).length })).map(({ kind, n }) => (n > 0 ? fill(t.files.count[kind], { n }) : '')) },
  ] as const;
  return (
    <div className={styles.fields}>
      <TextArea
        label={t.description}
        placeholder={t.descriptionPh}
        rows={5}
        value={listing.description ?? ''}
        maxLength={LIMITS.description}
        help={t.descriptionHelp}
        error={hasContact(listing.description) ? t.noContact : undefined}
        onChange={(e) => set({ description: e.target.value || null })}
      />
      <div>
        <p className={styles.pickLabel}>{t.check}</p>
        <ul className={styles.check}>
          {parts.map(({ step, lines }) => (
            <li key={step}>
              <button type="button" className={styles.checkLine} onClick={() => onGo(step)}>
                <span>
                  <b>{t.parts[step]}</b>
                  <span>{lines.filter(Boolean).join(' · ') || t.nothingSaid}</span>
                </span>
                <span className={styles.changeWord}>
                  {messages.customer.change}
                  <Icon path={ICON.chevronRight} size={15} strokeWidth={2.4} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
