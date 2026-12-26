'use client';

import {
  cleanPincodeInput,
  cleanText,
  FILE_KINDS,
  floorsFit,
  hasContact,
  LIMITS,
  type ListingField,
  type ListingFields,
  listingAnswerOk,
  listingAsks,
  listingMissing,
  type ListingStep,
  listingSteps,
  pincodeIn,
  unitsOf,
} from '@aangan/validation';
import { useEffect, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { rupees } from '../../../lib/money';
import { PIN } from '../_admin/MemberRows';
import guide from '../_customer/Guide.module.css';
import { Ask } from './Ask';
import { NumberField } from './fields';
import { PinBox } from './PinBox';
import styles from './Property.module.css';
import { depositOf, type Entry, factsOf, type ListingFull, nameIn, placeOf, priceOf, rateText, titleOf, type Words, wordsFor } from './property-types';
import { MoreQuestions, Needed } from './questions';

export interface StepProps {
  listing: ListingFull;
  /** The answers; `shown` = what the preview shows meanwhile (names of a city, an area). */
  set: (answers: Partial<ListingFields>, shown?: Partial<ListingFull>) => void;
}
/** More areas or cities than this are found by typing: the screen stays short. */
const CHIPS = 8;

/** Why "Next" (or, without a step, "Send") is off, in one line: what is missing first, then what is written wrong. */
export function whatIsLeft(listing: ListingFull, step: ListingStep | undefined, t: Words): string | null {
  const missing = listingMissing({ ...listing, areaText: listing.areaText?.trim() || null }, step);
  if (missing[0]) return fill(missing.length > 1 ? t.missingMore : t.missing, { w: t.fields[missing[0]], n: missing.length - 1 });
  const asked = (step ? [step] : listingSteps(listing)).flatMap((s) => {
    const { need, more } = listingAsks(listing, s);
    return [...need, ...more, ...(s === 'place' ? (['areaText'] as const) : [])];
  });
  const wrong = asked.find((f) => !listingAnswerOk(f, listing[f])) ?? (asked.includes('floors') && !floorsFit(listing) ? 'floors' : undefined);
  return wrong ? fill(t.notRight, { w: t.fields[wrong] }) : null;
}

export function PlaceStep({ listing, set }: StepProps) {
  const { messages, locale } = usePreferences();
  const t = messages.property;
  const [cities, setCities] = useState<Entry[]>([]);
  const [areas, setAreas] = useState<{ of: string; list: Entry[] }>({ of: '', list: [] });
  const [find, setFind] = useState('');
  const [left, setLeft] = useState(false);
  const [codeLeft, setCodeLeft] = useState(false);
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
  const { more } = listingAsks(listing, 'place');
  // A pincode inside the address stands in its own box at once (the server reads it the same way).
  const writeAddress = (address: string) => {
    const pincode = pincodeIn(address);
    set({ address: address || null, ...(pincode && pincode !== listing.pincode ? { pincode } : {}) });
  };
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
      <Ask title={t.fields.pincode}>
        <TextField
          label={t.fields.pincode}
          className={styles.bare}
          style={{ maxWidth: 260 }}
          inputMode="numeric"
          autoComplete="off"
          placeholder="362001"
          value={listing.pincode ?? ''}
          help={t.pincodeHelp}
          onChange={(e) => {
            setCodeLeft(false);
            set({ pincode: cleanPincodeInput(e.target.value) || null });
          }}
          onBlur={() => setCodeLeft(true)}
          error={codeLeft && !listingAnswerOk('pincode', listing.pincode) ? t.needPincode : undefined}
        />
      </Ask>
      <Ask title={t.fields.address}>
        <div className={styles.bare}>
          <TextArea label={t.fields.address} rows={2} style={{ minHeight: 80 }} value={listing.address ?? ''} maxLength={LIMITS.address} autoComplete="off" help={t.addressHelp} onChange={(e) => writeAddress(e.target.value)} />
        </div>
      </Ask>
      <Ask title={t.map.title}>
        <PinBox pin={listing.pin} city={listing.city?.en ?? null} onChange={(pin) => set({ pin })} />
      </Ask>
      <MoreQuestions listing={listing} set={set} fields={more.filter((f) => !['pincode', 'address', 'pin'].includes(f))} />
    </>
  );
}

export function PriceStep({ listing, set }: StepProps) {
  const { messages } = usePreferences();
  const t = wordsFor(messages.property, listing);
  const rate = rateText(listing, t);
  const priceOk = listing.price !== null && listingAnswerOk('price', listing.price);
  const depositOk = listing.deposit !== null && listingAnswerOk('deposit', listing.deposit);
  const rent = listing.purpose === 'RENT';
  return (
    <>
      <Ask star title={t.q.size}>
        <div className={styles.sizeRow}>
          <NumberField bare label={t.fields.size} value={listing.size} decimals digits={8} onChange={(size) => set({ size })} error={listing.size && listingAnswerOk('size', listing.size) ? undefined : t.needSize} />
          <SelectBox
            label={t.unit}
            className={styles.unit}
            text={listing.unit ? t.units[listing.unit] : t.choose}
            value={listing.unit ?? ''}
            options={[...(listing.unit ? [] : [{ value: '', label: t.choose }]), ...unitsOf(listing.form).map((u) => ({ value: u as string, label: t.units[u] }))]}
            onChange={(v) => {
              const unit = unitsOf(listing.form).find((u) => u === v);
              if (unit) set({ unit });
            }}
          />
        </div>
      </Ask>
      <Ask star title={rent ? t.price : t.q.price}>
        <NumberField
          bare
          label={t.price}
          prefix="₹"
          value={listing.price}
          digits={10}
          onChange={(price) => set({ price })}
          help={priceOk ? [priceOf(listing, messages), rate].filter(Boolean).join('  ·  ') : t.priceHelp}
          error={priceOk ? undefined : t.needPrice}
        />
      </Ask>
      {rent ? (
        <Ask star title={t.q.deposit}>
          <NumberField bare label={t.fields.deposit} prefix="₹" value={listing.deposit} digits={10} onChange={(deposit) => set({ deposit })} help={t.depositHelp} error={depositOk ? undefined : t.needDeposit} />
        </Ask>
      ) : null}
      <MoreQuestions listing={listing} set={set} fields={listingAsks(listing, 'price').more} />
    </>
  );
}

/** What is asked depends on the kind of property, and on sold or given on rent (listingAsks). */
export function DetailsStep(props: StepProps) {
  const { need, more } = listingAsks(props.listing, 'details');
  return (
    <>
      <Needed fields={need} {...props} />
      <MoreQuestions fields={more} {...props} />
    </>
  );
}

/** Last step: once more everything, each part with "Change"; the description may be left out. */
export function WordsStep({ listing, set, onGo }: StepProps & { onGo: (step: ListingStep) => void }) {
  const { messages, locale } = usePreferences();
  const t = wordsFor(messages.property, listing);
  const text = (fields: readonly ListingField[]) => factsOf(listing, fields, t).map((f) => `${f.label}: ${f.value}`);
  const asked = (step: ListingStep) => text(Object.values(listingAsks(listing, step)).flat());
  const lines: Partial<Record<ListingStep, string[]>> = {
    type: [titleOf({ ...listing, bhk: null }, t, locale), t.purposes[listing.purpose]],
    owner: listing.whose ? [t.source[listing.whose][0] ?? '', listing.ownerName ?? '', listing.ownerPhone ?? ''] : [],
    place: [placeOf(listing, locale), listing.pincode ?? '', listing.address ?? '', listing.pin ? t.map.title : '', ...asked('place')],
    price: [listing.price ? (listing.purpose === 'RENT' ? priceOf(listing, messages) : rupees(listing.price)) : '', depositOf(listing, t) ?? '', ...asked('price')],
    details: asked('details'),
    media: FILE_KINDS.map((kind) => ({ kind, n: listing.files.filter((f) => f.kind === kind).length })).map(({ kind, n }) => (n > 0 ? fill(t.files.count[kind], { n }) : '')),
  };
  return (
    <>
      <Ask title={t.check}>
        <ul className={styles.check}>
          {listingSteps(listing).map((step) => {
            if (step === 'words') return null;
            const wrong = whatIsLeft(listing, step, t);
            return (
              <li key={step}>
                <button type="button" className={styles.checkLine} onClick={() => onGo(step)}>
                  <span>
                    <b>{t.parts[step]}</b>
                    {wrong ? <span className={styles.left}>{wrong}</span> : <span>{(lines[step] ?? []).filter(Boolean).join(' · ') || t.nothingSaid}</span>}
                  </span>
                  <span className={styles.changeWord}>
                    {messages.customer.change}
                    <Icon path={ICON.chevronRight} size={15} strokeWidth={2.4} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Ask>
      <Ask title={t.fields.description}>
        <div className={styles.bare}>
          <TextArea
            label={t.fields.description}
            placeholder={t.descriptionPh}
            rows={5}
            value={listing.description ?? ''}
            maxLength={LIMITS.description}
            help={t.descriptionHelp}
            error={hasContact(listing.description) ? t.noContact : undefined}
            onChange={(e) => set({ description: e.target.value || null })}
          />
        </div>
      </Ask>
    </>
  );
}
