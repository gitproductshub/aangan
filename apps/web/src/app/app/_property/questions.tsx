'use client';

import { AMENITIES, FACINGS, floorsFit, FURNISHINGS, hasContact, LIMITS, type ListingField, listingAnswerOk, MOST_BHK, OWNERSHIPS, POSSESSIONS, TENANTS, waterOf, ZONES } from '@aangan/validation';
import type { ReactNode } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { Ask, MoreBox } from './Ask';
import { CountPick, NumberField, Pick, PickMany } from './fields';
import styles from './Property.module.css';
import { type ListingFull, type Words, wordsFor } from './property-types';
import type { StepProps } from './steps';

/** What is left out under "More information", put together by subject; a question that is in none of these has its own card. */
const GROUPS: [keyof Words['groups'], ListingField[]][] = [
  ['sizes', ['carpet', 'builtUp', 'superBuiltUp']],
  ['building', ['floor', 'floors', 'lift', 'parking', 'possession']],
  ['direction', ['facing', 'vastu']],
  ['papers', ['ownership', 'gated']],
  ['works', ['power', 'truck']],
  ['near', ['school', 'hospital']],
];
export const isFilled = (value: unknown): boolean => value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0);

/** The needed questions of a step, each in its own card with a star. */
export function Needed({ fields, ...step }: StepProps & { fields: readonly ListingField[] }) {
  const t = wordsFor(usePreferences().messages.property, step.listing);
  return fields.map((field) => (
    <Ask key={field} star title={questionOf(field, step.listing, t)}>
      <Question field={field} label={questionOf(field, step.listing, t)} bare {...step} />
    </Ask>
  ));
}
function questionOf(field: ListingField, { form }: Pick<ListingFull, 'form'>, t: Words): string {
  if (form === 'FLAT' && field === 'floor') return t.flat.floor;
  if (form === 'HOME' && field === 'floors') return t.house.floors;
  return field in t.q ? t.q[field as keyof Words['q']] : t.fields[field];
}

/** Everything of a step that may be left out; `children` = cards that only this step has. */
export function MoreQuestions({ fields, filled = 0, children, ...step }: StepProps & { fields: readonly ListingField[]; filled?: number; children?: ReactNode }) {
  const t = usePreferences().messages.property;
  if (fields.length === 0 && !children) return null;
  const done = new Set<ListingField>();
  const cards = fields.map((field) => {
    if (done.has(field)) return null;
    const [group, all] = GROUPS.find(([, members]) => members.includes(field)) ?? [null, [field]];
    const mine = all.filter((f) => fields.includes(f));
    mine.forEach((f) => done.add(f));
    const alone = mine.length === 1;
    const { listing } = step;
    return (
      <Ask key={field} title={group && !alone ? t.groups[group] : t.fields[field]}>
        {group === 'sizes' && listing.unit ? <p className={styles.hint}>{fill(t.sizesHelp, { u: t.units[listing.unit] })}</p> : null}
        {mine.map((f) => (
          <Question key={f} field={f} label={t.fields[f]} bare={alone} {...step} />
        ))}
      </Ask>
    );
  });
  return (
    <MoreBox filled={filled + fields.filter((f) => isFilled(step.listing[f])).length}>
      {children}
      {cards}
    </MoreBox>
  );
}

/** One question, asked the way its answer is given: buttons, a number, or a few words. */
function Question({ field, label, bare = false, listing, set }: StepProps & { field: ListingField; label: string; bare?: boolean }) {
  const t = usePreferences().messages.property;
  const named = <T extends string>(values: readonly T[], names: Record<T, string>) => values.map((value) => ({ value, label: names[value] }));
  const big = listing.form === 'FARM';
  const box = { label, bare };
  switch (field) {
    case 'bhk':
      return <Pick {...box} value={listing.bhk} options={Array.from({ length: MOST_BHK }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} onChange={(bhk) => set({ bhk })} />;
    case 'floor':
      return (
        <CountPick
          {...box}
          from={0}
          to={10}
          names={{ 0: t.groundShort }}
          more={t.higher}
          moreLabel={t.floorNo}
          value={listing.floor}
          // A building that is lower than that: how many floors it has is asked again.
          onChange={(floor) => set({ floor, ...(floorsFit({ floor, floors: listing.floors }) ? {} : { floors: null }) })}
        />
      );
    case 'floors': {
      // Not less than the floor it is on.
      const from = Math.min(Math.max(1, listing.floor ?? 1), LIMITS.floors);
      return <CountPick {...box} key={from} from={from} to={Math.min(from + (listing.form === 'HOME' ? 4 : 9), LIMITS.floors)} more={t.higher} moreLabel={t.floorsNo} value={listing.floors} error={floorsFit(listing) ? undefined : t.floorHigh} onChange={(floors) => set({ floors })} />;
    }
    case 'parking':
      return <CountPick {...box} from={0} to={4} names={{ 0: t.no }} more={t.higher} moreLabel={t.fields.parking} value={listing.parking} error={listingAnswerOk('parking', listing.parking) ? undefined : fill(t.atMost, { n: LIMITS.parking })} onChange={(parking) => set({ parking })} />;
    case 'power':
    case 'maintenance':
      return <NumberField {...box} digits={field === 'power' ? 5 : 7} {...(field === 'power' ? { help: t.parkingHelp } : { prefix: '₹', help: t.monthly })} value={listing[field]} onChange={(v) => set({ [field]: v })} />;
    case 'carpet':
    case 'builtUp':
    case 'superBuiltUp':
      return <NumberField {...box} decimals digits={8} value={listing[field]} onChange={(v) => set({ [field]: v })} error={listingAnswerOk(field, listing[field]) ? undefined : t.needSize} />;
    case 'tenants':
      return <PickMany {...box} hint={t.needMany} options={named(TENANTS, t.tenant)} value={listing.tenants} onChange={(tenants) => set({ tenants })} />;
    case 'water':
      return <PickMany {...box} big={big} hint={t.needMany} options={named(waterOf(listing.form), t.waters)} value={listing.water} onChange={(water) => set({ water })} />;
    case 'amenities':
      return <PickMany {...box} options={named(AMENITIES, t.amenity)} value={listing.amenities} onChange={(amenities) => set({ amenities })} />;
    case 'furnishing':
      return <Pick {...box} value={listing.furnishing} options={named(FURNISHINGS, t.furnishings)} onChange={(furnishing) => set({ furnishing })} />;
    case 'possession':
      return <Pick {...box} value={listing.possession} options={named(POSSESSIONS, t.possessions)} onChange={(possession) => set({ possession })} />;
    case 'ownership':
      return <Pick {...box} value={listing.ownership} options={named(OWNERSHIPS, t.ownerships)} onChange={(ownership) => set({ ownership })} />;
    case 'facing':
      return <Pick {...box} value={listing.facing} options={named(FACINGS, t.facings)} onChange={(facing) => set({ facing })} />;
    case 'zone':
      return <Pick {...box} value={listing.zone} options={named(ZONES, t.zones)} onChange={(zone) => set({ zone })} />;
    case 'lift':
    case 'vastu':
    case 'gated':
    case 'road':
    case 'truck':
      return (
        <Pick
          {...box}
          big={big}
          value={listing[field]}
          options={[
            { value: true, label: t.yes },
            { value: false, label: t.no },
          ]}
          onChange={(v) => set({ [field]: v })}
        />
      );
    case 'school':
    case 'hospital':
      return <TextField label={label} className={bare ? styles.bare : undefined} placeholder={t.nearPh[field]} value={listing[field] ?? ''} maxLength={LIMITS.nearby} autoComplete="off" onChange={(e) => set({ [field]: e.target.value || null })} error={hasContact(listing[field]) ? t.noContact : undefined} />;
    case 'survey':
      return <TextField label={label} className={bare ? styles.bare : undefined} placeholder={t.surveyPh} value={listing.survey ?? ''} maxLength={LIMITS.survey} autoComplete="off" help={t.addressHelp} onChange={(e) => set({ survey: e.target.value || null })} />;
    // City, area, size, price, photos: these have their own cards (steps.tsx).
    default:
      return null;
  }
}
