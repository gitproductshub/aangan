'use client';

import { FURNISHINGS, LIMITS, type ListingPurpose, POSSESSIONS, purposeFits, SEARCH_BHK, SEARCH_SORTS, searchMore, type SearchMore, type SearchSort, TENANTS, ZONES } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { Chip, ChipGroup } from '../../../components/Chip';
import { FieldBox } from '../../../components/FieldBox';
import { Icon, ICON } from '../../../components/icons';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { priceText, rupees } from '../../../lib/money';
import { Nothing } from '../_admin/ControlTable';
import { FILTER, SEARCH } from '../_admin/ListTools';
import { PIN } from '../_admin/MemberRows';
import { FIRST } from '../_admin/useList';
import type { CustomerStart } from '../_customer/customer-types';
import { type Entry, nameIn, typeIcon } from '../_property/property-types';
import { useMember } from '../member-context';
import { BUDGET, findPath, isNarrow, moreCount, noWish, type Wish, withPurpose, withType } from './find-types';
import styles from './Find.module.css';
import { type FindView, keepFind, keptFind } from './kept';
import { Results } from './Results';

const ALL = 'ALL';
const has = (e: Entry, name: string) => [e.en, e.hi, e.gu].some((n) => n?.toLowerCase() === name.trim().toLowerCase());

/** The lists of the filters, and the member's own city the first time. */
function useLists(view: FindView, patch: (next: Partial<FindView>) => void) {
  const [types, setTypes] = useState<Entry[]>([]);
  const [cities, setCities] = useState<Entry[] | null>(null);
  const [areas, setAreas] = useState<{ of: string; list: Entry[] }>({ of: '', list: [] });
  const { cityId } = view.wish;
  useEffect(() => {
    void api<Entry[]>('/lists/PROPERTY').then((res) => res.ok && setTypes(res.data));
    void Promise.all([api<Entry[]>('/lists/CITY'), view.cityKnown ? null : api<CustomerStart>('/customer/start')]).then(([list, start]) => {
      if (list.ok) setCities(list.data);
      if (!start) return;
      const own = start.ok && list.ok ? list.data.find((c) => has(c, start.data.city ?? '')) : undefined;
      patch({ cityKnown: true, wish: { ...view.wish, cityId: own?.id ?? null } });
    });
    // Once: the first view is the one that counts.
  }, []);
  useEffect(() => {
    if (cityId) void api<Entry[]>(`/lists/AREA?of=${cityId}`).then((res) => res.ok && setAreas({ of: cityId, list: res.data }));
  }, [cityId]);
  return { types, cities: cities ?? [], areas: areas.of === cityId ? areas.list : [] };
}

/** Finding a property (P5 Kharidna, Rent; Phase 3.6): buy or rent, the kind, where, the budget, and more only when it is wanted. */
export function FindScreen({ purpose }: { purpose: ListingPurpose }) {
  const { messages, locale } = usePreferences();
  const t = messages.find;
  const p = messages.property;
  const { id: memberId } = useMember();
  const [view, setView] = useState(() => keptFind(memberId, purpose));
  useEffect(() => keepFind(memberId, view), [memberId, view]);
  const patch = (next: Partial<FindView>) => setView((v) => ({ ...v, ...next }));
  const change = (next: Partial<Wish> | ((w: Wish) => Wish)) => setView((v) => ({ ...v, place: FIRST, wish: typeof next === 'function' ? next(v.wish) : { ...v.wish, ...next } }));
  const { types, cities, areas } = useLists(view, patch);
  const { wish, text } = view;
  const rent = wish.purpose === 'RENT';

  // The search starts by itself a moment after the last letter.
  useEffect(() => {
    const q = text.trim().length >= 2 ? text.trim() : '';
    if (q === wish.q) return;
    const id = window.setTimeout(() => change({ q }), 350);
    return () => window.clearTimeout(id);
    // `change` only writes state.
  }, [text, wish.q]);

  const picks = (list: Entry[], all: string) => [{ value: ALL, label: all }, ...list.map((e) => ({ value: e.id, label: nameIn(e, locale) }))];
  const idOf = (value: string) => (value === ALL ? null : value);
  const nameOf = (list: Entry[], id: string | null, all: string) => {
    const found = list.find((e) => e.id === id);
    return found ? nameIn(found, locale) : all;
  };
  const money = (n: number) => (rent ? rupees(n) : priceText(n, messages.money));
  const budget = (side: 'min' | 'max') => {
    const now = wish[side];
    const fits = BUDGET[wish.purpose].filter((n) => (side === 'min' ? wish.max === null || n < wish.max : wish.min === null || n > wish.min));
    const word = side === 'min' ? t.from : t.upTo;
    return (
      <SelectBox
        className={styles.pick}
        label={side === 'min' ? t.budgetFrom : t.budgetTo}
        text={now ? fill(word, { p: money(now) }) : side === 'min' ? t.budgetFrom : t.budgetTo}
        value={now ? String(now) : ALL}
        options={[{ value: ALL, label: t.anyPrice }, ...fits.map((n) => ({ value: String(n), label: money(n) }))]}
        onChange={(v) => change({ [side]: v === ALL ? null : Number(v) })}
      />
    );
  };

  const asked = searchMore(wish);
  /** The answers of one "more" filter: a tap on the chosen one takes it off again. */
  const answers: Record<SearchMore, [string | number | true, string][]> = {
    bhk: SEARCH_BHK.map((n) => [n, n === SEARCH_BHK.at(-1) ? fill(t.bhkMore, { n }) : fill(p.bhkOf, { n })]),
    tenants: TENANTS.map((v) => [v, p.tenant[v]]),
    furnishing: FURNISHINGS.map((v) => [v, p.furnishings[v]]),
    possession: POSSESSIONS.map((v) => [v, p.possessions[v]]),
    zone: ZONES.map((v) => [v, p.zones[v]]),
    road: [[true, p.yes]],
  };
  const setMore = (key: SearchMore, value: string | number | true) => {
    const { [key]: now, ...rest } = wish.more;
    change({ more: now === value ? rest : { ...rest, [key]: value } });
  };
  const n = moreCount(wish);
  const clear = () => setView((v) => ({ ...v, text: '', place: FIRST, wish: { ...noWish(wish.purpose), cityId: wish.cityId, sort: wish.sort } }));

  const typeButton = (e: Entry | null) => (
    <button key={e?.id ?? ALL} type="button" aria-pressed={wish.typeId === (e?.id ?? null)} className={styles.type} onClick={() => change((w) => withType(w, e))}>
      <span className={styles.typeMark}>
        <Icon path={e ? typeIcon(e.id, e.form) : 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'} size={22} strokeWidth={1.8} />
      </span>
      {e ? nameIn(e, locale) : messages.admin.all}
    </button>
  );

  return (
    <div className={styles.page}>
      <section className={`${styles.card} ${styles.ask}`} aria-label={t.title}>
        <div className={styles.top}>
          <OptionGroup
            label={t.forWhat}
            options={[
              { value: 'SELL', label: t.buy },
              { value: 'RENT', label: t.rent },
            ]}
            value={wish.purpose}
            onChange={(next: ListingPurpose) => change((w) => withPurpose(w, next))}
          />
          <FieldBox className={styles.search}>
            <Icon path={SEARCH} size={18} />
            <input type="search" aria-label={t.where} placeholder={t.wherePh} value={text} maxLength={LIMITS.search} autoComplete="off" enterKeyHint="search" onChange={(e) => patch({ text: e.target.value })} />
          </FieldBox>
        </div>
        <div role="group" aria-label={t.kind} className={styles.types}>
          {[null, ...types.filter((e) => purposeFits(wish.purpose, e.form ?? 'OTHER'))].map(typeButton)}
        </div>
        <div className={styles.picks}>
          <SelectBox className={styles.pick} label={p.city} icon={PIN} text={nameOf(cities, wish.cityId, t.allCities)} value={wish.cityId ?? ALL} options={picks(cities, t.allCities)} onChange={(v) => change({ cityId: idOf(v), areaId: null })} />
          {areas.length > 0 ? <SelectBox className={styles.pick} label={t.area} text={nameOf(areas, wish.areaId, t.allAreas)} value={wish.areaId ?? ALL} options={picks(areas, t.allAreas)} onChange={(v) => change({ areaId: idOf(v) })} /> : null}
          {budget('min')}
          {budget('max')}
          {asked.length > 0 ? (
            <button type="button" aria-expanded={view.open} className={styles.more} onClick={() => patch({ open: !view.open })}>
              <Icon path={FILTER} size={17} />
              {n > 0 ? fill(t.moreOf, { n }) : t.more}
              <Icon path={ICON.chevronDown} size={16} className={view.open ? styles.up : undefined} />
            </button>
          ) : null}
        </div>
        {view.open && asked.length > 0 ? (
          <div className={styles.moreBox}>
            {asked.map((key) => (
              <div key={key}>
                <p className={styles.moreName}>{p.fields[key]}</p>
                <ChipGroup label={p.fields[key]}>
                  {answers[key].map(([value, label]) => (
                    <Chip key={label} selected={wish.more[key] === value} className={styles.chip} onClick={() => setMore(key, value)}>
                      {label}
                    </Chip>
                  ))}
                </ChipGroup>
              </div>
            ))}
          </div>
        ) : null}
      </section>
      {view.cityKnown ? (
        <Results
          path={findPath(wish)}
          place={view.place}
          onPlace={(place) => patch({ place })}
          head={(total) => (
            <div className={styles.line}>
              <p className={styles.howMany} aria-live="polite">
                {fill(t.count, { n: total })}
              </p>
              {isNarrow(wish) ? (
                <button type="button" className={styles.clear} onClick={clear}>
                  {t.clear}
                </button>
              ) : null}
              <SelectBox className={styles.sort} label={t.sortBy} text={t.sorts[wish.sort]} value={wish.sort} options={SEARCH_SORTS.map((s) => ({ value: s, label: t.sorts[s] }))} onChange={(v) => change({ sort: v as SearchSort })} />
            </div>
          )}
          empty={
            <div className={`${styles.card} ${styles.none}`}>
              <Nothing icon={SEARCH} title={t.none} sub={isNarrow(wish) ? t.noneSub : t.noneYet} />
            </div>
          }
        />
      ) : null}
    </div>
  );
}
