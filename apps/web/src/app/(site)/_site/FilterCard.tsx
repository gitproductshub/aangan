'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { LIMITS, NEAR_KM, searchMore, type SearchMore } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Chip, ChipGroup } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { priceText, rupees } from '../../../lib/money';
import { DialogFrame } from '../../app/_admin/DialogFrame';
import { BUDGET, moreAnswers } from '../../app/_find/find-types';
import { nameIn } from '../../app/_property/property-types';
import styles from './List.module.css';
import site from './Site.module.css';
import { FUNNEL } from './site-icons';
import { NEAR_START, type SiteMore, type SiteSearch } from './site-links';
import type { SitePlace, SiteType } from './site-types';

function usePlaces(of?: string): SitePlace[] {
  const [found, setFound] = useState<{ of: string; list: SitePlace[] } | null>(null);
  const path = `/site/places${of === undefined ? '' : `?of=${of}`}`;
  useEffect(() => {
    if (of !== '') void api<SitePlace[]>(path).then((res) => res.ok && setFound({ of: path, list: res.data }));
  }, [of, path]);
  return found?.of === path ? found.list : [];
}

/** "More filters" of the website: the place, the budget and what is asked about this kind of property. Nothing changes before "Show". */
export function FilterCard({ search, kind, onClose, onShow }: { search: SiteSearch; kind: SiteType | undefined; onClose: () => void; onShow: (next: SiteSearch) => void }) {
  const { messages, locale } = usePreferences();
  const { site: t, find, property } = messages;
  const [asked, setAsked] = useState<SiteSearch>(search);
  const set = (next: Partial<SiteSearch>) => setAsked((old) => ({ ...old, ...next }));
  const cities = usePlaces();
  const areas = usePlaces(asked.city ?? '');
  const rent = asked.purpose === 'RENT';
  const money = (n: number) => (rent ? rupees(n) : priceText(n, t.money));
  const budget = (side: 'min' | 'max') => {
    const now = asked[side];
    const other = asked[side === 'min' ? 'max' : 'min'];
    // The budgets of the start page lie between these steps.
    const steps = [...new Set([...BUDGET[asked.purpose], ...(now ? [now] : [])])].sort((a, b) => a - b);
    return (
      <label>
        {side === 'min' ? find.budgetFrom : find.budgetTo}
        <select data-field value={now ?? ''} onChange={(e) => set({ [side]: Number(e.target.value) || undefined })}>
          <option value="">{find.anyPrice}</option>
          {steps
            .filter((n) => n === now || !other || (side === 'min' ? n < other : n > other))
            .map((n) => (
              <option key={n} value={n}>
                {money(n)}
              </option>
            ))}
        </select>
      </label>
    );
  };
  const answers = moreAnswers(messages);
  const more: SiteMore = asked.more ?? {};
  const pick = (key: SearchMore, value: string | number | true) => {
    const { [key]: now, ...rest } = more;
    set({ more: now === value ? rest : { ...rest, [key]: value } });
  };
  const show = (e: FormEvent) => {
    e.preventDefault();
    onShow({ ...asked, q: asked.q?.trim() || undefined });
  };
  const options = (list: SitePlace[]) =>
    list.map((p) => (
      <option key={p.id} value={p.id}>
        {nameIn(p, locale)}
      </option>
    ));
  return (
    <DialogFrame title={find.more} icon={FUNNEL} busy={false} error={null} onClose={onClose}>
      <form className={styles.filterForm} onSubmit={show}>
        <Chip data-first className={styles.choice} selected={asked.near !== undefined} onClick={() => set(asked.near === undefined ? { near: NEAR_START, city: undefined, area: undefined } : { near: undefined, sort: asked.sort === 'NEAR' ? undefined : asked.sort })}>
          {t.near}
        </Chip>
        <div className={`${site.searchFields} ${styles.fields}`}>
          <label>
            {t.where}
            <input data-field type="text" value={asked.q ?? ''} onChange={(e) => set({ q: e.target.value })} placeholder={t.wherePh} maxLength={LIMITS.search} autoComplete="off" enterKeyHint="search" />
          </label>
        </div>
        <div className={`${site.searchFields} ${styles.fields}`}>
          {asked.near !== undefined ? (
            <label>
              {find.howFar}
              <select data-field value={asked.near} onChange={(e) => set({ near: Number(e.target.value) })}>
                {NEAR_KM.map((km) => (
                  <option key={km} value={km}>
                    {fill(find.within, { n: km })}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              {property.city}
              <select data-field value={asked.city ?? ''} onChange={(e) => set({ city: e.target.value || undefined, area: undefined })}>
                <option value="">{find.allCities}</option>
                {options(cities)}
              </select>
            </label>
          )}
          {asked.near === undefined && areas.length ? (
            <label>
              {find.area}
              <select data-field value={asked.area ?? ''} onChange={(e) => set({ area: e.target.value || undefined })}>
                <option value="">{find.allAreas}</option>
                {options(areas)}
              </select>
            </label>
          ) : null}
        </div>
        <div className={`${site.searchFields} ${styles.fields}`}>
          {budget('min')}
          {budget('max')}
        </div>
        {searchMore({ form: kind?.form ?? null, purpose: asked.purpose }).map((key) => (
          <div key={key}>
            <p className={styles.question}>{property.fields[key]}</p>
            <ChipGroup label={property.fields[key]}>
              {answers[key].map(([value, words]) => (
                <Chip key={words} className={styles.choice} selected={more[key] === value} onClick={() => pick(key, value)}>
                  {words}
                </Chip>
              ))}
            </ChipGroup>
          </div>
        ))}
        <div className={styles.ends}>
          <Button type="button" variant="outline" onClick={() => setAsked({ purpose: asked.purpose, type: asked.type })}>
            {find.clear}
          </Button>
          <Button type="submit">{t.show}</Button>
        </div>
      </form>
    </DialogFrame>
  );
}
