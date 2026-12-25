'use client';

import {
  AMENITIES,
  cleanText,
  FACINGS,
  FILE_KINDS,
  floorsFit,
  FURNISHINGS,
  hasContact,
  LIMITS,
  type ListingField,
  type ListingFields,
  listingAnswerOk,
  listingDetails,
  listingMore,
  type ListingStep,
  MOST_BHK,
  OWNERSHIPS,
  POSSESSIONS,
  TENANTS,
  unitsOf,
  waterOf,
  ZONES,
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
import { NumberField, Pick, PickMany } from './fields';
import { PinBox } from './PinBox';
import styles from './Property.module.css';
import { depositOf, type Entry, factsOf, type ListingFull, nameIn, placeOf, priceOf, rateText, titleOf, wordsFor } from './property-types';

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
  const t = wordsFor(messages.property, listing);
  const rate = rateText(listing, t);
  const priceOk = listing.price !== null && listingAnswerOk('price', listing.price);
  const depositOk = listing.deposit !== null && listingAnswerOk('deposit', listing.deposit);
  return (
    <div className={styles.fields}>
      <NumberField label={t.fields.size} value={listing.size} decimals digits={8} onChange={(size) => set({ size })} error={listing.size && listingAnswerOk('size', listing.size) ? undefined : t.needSize} />
      <Pick label={t.unit} big={listing.form === 'FARM'} value={listing.unit} options={unitsOf(listing.form).map((u) => ({ value: u, label: t.units[u] }))} onChange={(unit) => unit && set({ unit })} />
      <NumberField
        label={t.price}
        prefix="₹"
        value={listing.price}
        digits={10}
        onChange={(price) => set({ price })}
        help={priceOk ? [priceOf(listing, messages), rate].filter(Boolean).join('  ·  ') : t.priceHelp}
        error={priceOk ? undefined : t.needPrice}
      />
      {listing.purpose === 'RENT' ? <NumberField label={t.fields.deposit} prefix="₹" value={listing.deposit} digits={10} onChange={(deposit) => set({ deposit })} help={t.depositHelp} error={depositOk ? undefined : t.needDeposit} /> : null}
    </div>
  );
}

/** What is asked depends on the kind of property, and on sold or given on rent (listingDetails). */
export function DetailsStep({ listing, set }: StepProps) {
  const { messages } = usePreferences();
  const t = messages.property;
  const asked = listingDetails(listing);
  const whole = (field: 'floor' | 'floors' | 'parking' | 'maintenance' | 'power', digits: number, more: { help?: string; error?: string; prefix?: string } = {}) =>
    asked.includes(field) ? (
      <NumberField key={field} label={t.fields[field]} digits={digits} value={listing[field]} onChange={(v) => set({ [field]: v })} {...more} error={more.error ?? (listingAnswerOk(field, listing[field]) ? undefined : fill(t.atMost, { n: LIMITS.parking }))} />
    ) : null;
  const size = (field: 'carpet' | 'builtUp' | 'superBuiltUp') => (asked.includes(field) ? <NumberField key={field} label={t.fields[field]} decimals digits={8} value={listing[field]} onChange={(v) => set({ [field]: v })} error={listingAnswerOk(field, listing[field]) ? undefined : t.needSize} /> : null);
  const sizes = [size('carpet'), size('builtUp'), size('superBuiltUp')];
  const named = <T extends string>(values: readonly T[], names: Record<T, string>) => values.map((value) => ({ value, label: names[value] }));
  return (
    <div className={styles.fields}>
      {asked.includes('tenants') ? <PickMany label={t.fields.tenants} hint={listing.tenants.length ? t.needMany : t.needTenants} options={named(TENANTS, t.tenant)} value={listing.tenants} onChange={(tenants) => set({ tenants })} /> : null}
      {asked.includes('furnishing') ? <Pick label={t.fields.furnishing} value={listing.furnishing} options={named(FURNISHINGS, t.furnishings)} onChange={(furnishing) => set({ furnishing })} /> : null}
      {asked.includes('bhk') ? <Pick label={t.fields.bhk} value={listing.bhk} options={Array.from({ length: MOST_BHK }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} onChange={(bhk) => set({ bhk })} /> : null}
      {asked.includes('zone') ? <Pick label={t.fields.zone} value={listing.zone} options={named(ZONES, t.zones)} onChange={(zone) => set({ zone })} /> : null}
      {asked.includes('water') ? <PickMany label={t.fields.water} big={listing.form === 'FARM'} hint={t.needMany} options={named(waterOf(listing.form), t.waters)} value={listing.water} onChange={(water) => set({ water })} /> : null}
      {asked.includes('road') ? <YesNo field="road" listing={listing} set={set} /> : null}
      {asked.includes('truck') ? <YesNo field="truck" listing={listing} set={set} /> : null}
      <div className={styles.pair}>
        {whole('floor', 2, { help: t.floorHelp, error: floorsFit(listing) ? undefined : t.floorHigh })}
        {whole('floors', 2)}
        {whole('power', 5, { help: t.parkingHelp })}
        {whole('parking', 2, { help: t.parkingHelp })}
        {whole('maintenance', 7, { prefix: '₹', help: t.monthly })}
      </div>
      {asked.includes('lift') ? <YesNo field="lift" listing={listing} set={set} /> : null}
      {asked.includes('survey') ? <TextField label={t.surveyLabel} placeholder={t.surveyPh} value={listing.survey ?? ''} maxLength={LIMITS.survey} autoComplete="off" help={t.addressHelp} onChange={(e) => set({ survey: e.target.value || null })} /> : null}
      {sizes.some(Boolean) ? (
        <div>
          <p className={styles.pickLabel}>{t.sizes}</p>
          <p className={styles.hint}>{listing.unit ? fill(t.sizesHelp, { u: t.units[listing.unit] }) : null}</p>
          <div className={`${styles.pair} ${styles.three} ${styles.under}`}>{sizes}</div>
        </div>
      ) : null}
    </div>
  );
}
function YesNo({ field, listing, set }: StepProps & { field: 'lift' | 'vastu' | 'gated' | 'road' | 'truck' }) {
  const t = usePreferences().messages.property;
  return (
    <Pick
      label={t.fields[field]}
      big={field === 'road'}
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
  const asked = listingMore(listing);
  const near = (field: 'school' | 'hospital') =>
    asked.includes(field) ? (
      <TextField key={field} label={t.fields[field]} placeholder={t.nearPh[field]} value={listing[field] ?? ''} maxLength={LIMITS.nearby} autoComplete="off" onChange={(e) => set({ [field]: e.target.value || null })} error={hasContact(listing[field]) ? t.noContact : undefined} />
    ) : null;
  return (
    <div className={styles.fields}>
      <Pick label={t.fields.facing} value={listing.facing} options={FACINGS.map((f) => ({ value: f, label: t.facings[f] }))} onChange={(facing) => set({ facing })} />
      {asked.includes('possession') ? <Pick label={t.fields.possession} value={listing.possession} options={POSSESSIONS.map((p) => ({ value: p, label: t.possessions[p] }))} onChange={(possession) => set({ possession })} /> : null}
      {asked.includes('ownership') ? <Pick label={t.fields.ownership} value={listing.ownership} options={OWNERSHIPS.map((o) => ({ value: o, label: t.ownerships[o] }))} onChange={(ownership) => set({ ownership })} /> : null}
      <div className={styles.pair}>
        {asked.includes('vastu') ? <YesNo field="vastu" listing={listing} set={set} /> : null}
        {asked.includes('gated') ? <YesNo field="gated" listing={listing} set={set} /> : null}
      </div>
      {asked.includes('amenities') ? <PickMany label={t.fields.amenities} options={AMENITIES.map((a) => ({ value: a, label: t.amenity[a] }))} value={listing.amenities} onChange={(amenities) => set({ amenities })} /> : null}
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
  const t = wordsFor(messages.property, listing);
  const [details, more] = [listingDetails(listing), listingMore(listing)];
  const text = (fields: readonly ListingField[]) => factsOf(listing, fields, t).map((f) => `${f.label}: ${f.value}`);
  const parts = [
    { step: 'type', lines: [titleOf({ ...listing, bhk: null }, t, locale), t.purposes[listing.purpose]] },
    { step: 'place', lines: [placeOf(listing, locale), listing.address ?? '', listing.pin ? t.map.title : ''] },
    { step: 'price', lines: [listing.price ? (listing.purpose === 'RENT' ? priceOf(listing, messages) : rupees(listing.price)) : '', depositOf(listing, t) ?? '', ...text(['size'])] },
    ...(details.length > 0 ? [{ step: 'details', lines: text(details) } as const] : []),
    ...(more.length > 0 ? [{ step: 'more', lines: text(more) } as const] : []),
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
