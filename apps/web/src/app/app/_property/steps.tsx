'use client';

import {
  cleanPincodeInput,
  FILE_KINDS,
  floorsFit,
  hasContact,
  LIMITS,
  type ListingFields,
  listingAnswerOk,
  listingAsks,
  listingMissing,
  type ListingStep,
  listingSteps,
  pincodeIn,
  unitsOf,
} from '@aangan/validation';
import { useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { rupees } from '../../../lib/money';
import { Ask } from './Ask';
import { CityAndArea } from './CityAndArea';
import { NumberField } from './fields';
import { PinBox } from './PinBox';
import styles from './Property.module.css';
import { depositOf, factsOf, type ListingFull, placeOf, priceOf, rateText, titleOf, type Words, wordsFor } from './property-types';
import { MoreQuestions, Needed } from './questions';

export interface StepProps {
  listing: ListingFull;
  /** The answers; `shown` = what the preview shows meanwhile (names of a city, an area). */
  set: (answers: Partial<ListingFields>, shown?: Partial<ListingFull>) => void;
}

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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** What was answered in one part. */
function partOf(l: ListingFull, step: ListingStep): unknown[] {
  if (step === 'type') return [l.typeId];
  if (step === 'media') return l.files.map((f) => f.id);
  const { need, more } = listingAsks(l, step);
  return [...need, ...more, ...(step === 'place' ? (['areaText'] as const) : [])].map((field) => l[field] ?? null);
}

export function PlaceStep({ listing, set }: StepProps) {
  const t = usePreferences().messages.property;
  const [codeLeft, setCodeLeft] = useState(false);
  const { more } = listingAsks(listing, 'place');
  // A pincode inside the address stands in its own box at once (the server reads it the same way).
  const writeAddress = (address: string) => {
    const pincode = pincodeIn(address);
    set({ address: address || null, ...(pincode && pincode !== listing.pincode ? { pincode } : {}) });
  };
  return (
    <>
      <CityAndArea value={listing} set={set} />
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

/** Every part of a property with what was said in it, and "Change". `was` = as it stood before: a part that is different now says so. */
export function PartsList({ listing, was, onGo }: { listing: ListingFull; was?: ListingFull; onGo: (step: ListingStep) => void }) {
  const { messages, locale } = usePreferences();
  const t = wordsFor(messages.property, listing);
  const asked = (step: ListingStep) => factsOf(listing, Object.values(listingAsks(listing, step)).flat(), t).map((f) => `${f.label}: ${f.value}`);
  const lines: Partial<Record<ListingStep, string[]>> = {
    type: [titleOf({ ...listing, bhk: null }, t, locale), t.purposes[listing.purpose]],
    owner: listing.whose ? [t.source[listing.whose][0] ?? '', listing.ownerName ?? '', listing.ownerPhone ?? ''] : [],
    place: [placeOf(listing, locale), listing.pincode ?? '', listing.address ?? '', listing.pin ? t.map.title : '', ...asked('place')],
    price: [listing.price ? (listing.purpose === 'RENT' ? priceOf(listing, messages) : rupees(listing.price)) : '', depositOf(listing, t) ?? '', ...asked('price')],
    details: asked('details'),
    media: FILE_KINDS.map((kind) => ({ kind, n: listing.files.filter((f) => f.kind === kind).length })).map(({ kind, n }) => (n > 0 ? fill(t.files.count[kind], { n }) : '')),
  };
  const changed = (step: ListingStep) => was !== undefined && !same(partOf(listing, step), partOf(was, step));
  return (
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
                {changed(step) ? messages.listingHelp.changed : messages.customer.change}
                <Icon path={ICON.chevronRight} size={15} strokeWidth={2.4} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Last step: once more everything, each part with "Change"; the description may be left out. */
export function WordsStep({ listing, set, onGo }: StepProps & { onGo: (step: ListingStep) => void }) {
  const t = wordsFor(usePreferences().messages.property, listing);
  return (
    <>
      <Ask title={t.check}>
        <PartsList listing={listing} onGo={onGo} />
      </Ask>
      <DescriptionCard listing={listing} set={set} />
    </>
  );
}

/** The description, in his own words. */
export function DescriptionCard({ listing, set }: StepProps) {
  const t = wordsFor(usePreferences().messages.property, listing);
  return (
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
  );
}
