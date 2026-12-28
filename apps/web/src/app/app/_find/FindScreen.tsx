'use client';

import { LIMITS, type ListingPurpose, NEAR_KM, purposeFits, SEARCH_SORTS, type SearchMore, type SearchSort } from '@aangan/validation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Chip, ChipGroup } from '../../../components/Chip';
import { FieldBox } from '../../../components/FieldBox';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { fill } from '../../../i18n/config';
import { priceText, rupees } from '../../../lib/money';
import { SEARCH } from '../../../lib/page-icons';
import { Nothing } from '../_admin/ControlTable';
import { FILTER } from '../_admin/ListTools';
import { PIN } from '../_admin/MemberRows';
import { FIRST } from '../_admin/useList';
import guide from '../_customer/Guide.module.css';
import { type Entry, nameIn, typeIcon } from '../_property/property-types';
import { useWhereIAm } from '../_property/useWhereIAm';
import { useMember } from '../member-context';
import { BUDGET, findPath, isNarrow, moreAnswers, moreCount, moreFor, NEAR_START_KM, noWish, type Wish, withPurpose, withType } from './find-types';
import styles from './Find.module.css';
import { type FindView, keepFind, keptFind } from './kept';
import { Results } from './Results';
import { useLists } from './useLists';

const ALL = 'ALL';
const HERE = 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14';
/** About 100 metres: more is not needed to look around, and the server gets no more. */
const rough = (n: number) => Math.round(n * 1000) / 1000;
const nearOff = (w: Wish): Wish => ({ ...w, near: null, sort: w.sort === 'NEAR' ? 'NEW' : w.sort });

/** Finding a property (P5 Kharidna, Rent; Phase 3.6): buy or rent, the kind, where, the budget, and more only when it is wanted. */
export function FindScreen({ purpose }: { purpose: ListingPurpose }) {
  const { messages, locale } = usePreferences();
  const t = messages.find;
  const p = messages.property;
  const { id: memberId, role } = useMember();
  const [view, setView] = useState(() => keptFind(memberId, purpose));
  useEffect(() => keepFind(memberId, view), [memberId, view]);
  const patch = (next: Partial<FindView>) => setView((v) => ({ ...v, ...next }));
  const change = (next: Partial<Wish> | ((w: Wish) => Wish)) => setView((v) => ({ ...v, place: FIRST, wish: typeof next === 'function' ? next(v.wish) : { ...v.wish, ...next } }));
  const { wish, text } = view;
  const { types, cities, areas } = useLists(wish.cityId, view.cityKnown ? null : (cityId) => patch({ cityKnown: true, wish: { ...wish, cityId } }));
  const rent = wish.purpose === 'RENT';
  // "Near me" (Common p4): the place of the phone, only while this search is open; it is not kept.
  const here = useWhereIAm((at) => {
    const [lat, lng] = [rough(at.lat), rough(at.lng)];
    setView((v) => {
      const { near } = v.wish;
      if (near && near.lat === lat && near.lng === lng) return v;
      return { ...v, place: FIRST, cityKnown: true, wish: { ...v.wish, near: { lat, lng, km: near?.km ?? NEAR_START_KM }, sort: near ? v.wish.sort : 'NEAR' } };
    });
  });
  const toggleNear = () => {
    if (!wish.near && !here.asking) return here.ask();
    here.stop();
    if (wish.near) change(nearOff);
  };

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
    // A budget from "My requirements" may lie between the steps.
    const steps = now && !BUDGET[wish.purpose].includes(now) ? [...BUDGET[wish.purpose], now].sort((a, b) => a - b) : BUDGET[wish.purpose];
    const fits = steps.filter((n) => n === now || (side === 'min' ? wish.max === null || n < wish.max : wish.min === null || n > wish.min));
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

  const asked = moreFor(wish, role);
  const answers = moreAnswers(messages);
  const setMore = (key: SearchMore, value: string | number | true) => {
    const { [key]: now, ...rest } = wish.more;
    change({ more: now === value ? rest : { ...rest, [key]: value } });
  };
  const n = moreCount(wish);
  const clear = () => {
    here.stop();
    setView((v) => ({ ...v, text: '', place: FIRST, wish: { ...noWish(wish.purpose), cityId: wish.cityId, sort: nearOff(wish).sort } }));
  };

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
          {role === 'DEVELOPER' ? null : (
            <OptionGroup
              label={t.forWhat}
              options={[
                { value: 'SELL', label: t.buy },
                { value: 'RENT', label: t.rent },
              ]}
              value={wish.purpose}
              onChange={(next: ListingPurpose) => change((w) => withPurpose(w, next))}
            />
          )}
          <FieldBox className={styles.search}>
            <Icon path={SEARCH} size={18} />
            <input type="search" aria-label={t.where} placeholder={t.wherePh} value={text} maxLength={LIMITS.search} autoComplete="off" enterKeyHint="search" onChange={(e) => patch({ text: e.target.value })} />
          </FieldBox>
        </div>
        <div role="group" aria-label={t.kind} className={styles.types}>
          {[null, ...types.filter((e) => purposeFits(wish.purpose, e.form ?? 'OTHER'))].map(typeButton)}
        </div>
        <div className={styles.picks}>
          <button type="button" aria-pressed={wish.near !== null} aria-busy={here.asking} className={`${styles.more} ${styles.nearMe}`} onClick={toggleNear}>
            <Icon path={HERE} size={17} strokeWidth={1.9} />
            {here.asking && !wish.near ? t.nearAsking : t.nearMe}
            {wish.near ? <Icon path={ICON.close} size={15} strokeWidth={2.4} /> : null}
          </button>
          {wish.near ? (
            <SelectBox className={styles.pick} label={t.howFar} icon={PIN} text={fill(t.km, { n: wish.near.km })} value={String(wish.near.km)} options={NEAR_KM.map((km) => ({ value: String(km), label: fill(t.within, { n: km }) }))} onChange={(v) => change((w) => ({ ...w, near: w.near && { ...w.near, km: Number(v) } }))} />
          ) : (
            <SelectBox className={styles.pick} label={p.city} icon={PIN} text={nameOf(cities, wish.cityId, t.allCities)} value={wish.cityId ?? ALL} options={picks(cities, t.allCities)} onChange={(v) => change({ cityId: idOf(v), areaId: null })} />
          )}
          {areas.length > 0 && !wish.near ? <SelectBox className={styles.pick} label={t.area} text={nameOf(areas, wish.areaId, t.allAreas)} value={wish.areaId ?? ALL} options={picks(areas, t.allAreas)} onChange={(v) => change({ areaId: idOf(v) })} /> : null}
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
        {here.problem && !wish.near ? <OneLine className={guide.failed}>{here.problem === 'denied' ? p.map.denied : p.map.noPlace}</OneLine> : null}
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
              {isNarrow(wish) && (total > 0 || wish.near) ? (
                <button type="button" className={styles.clear} onClick={clear}>
                  {t.clear}
                </button>
              ) : null}
              <SelectBox className={styles.sort} label={t.sortBy} text={t.sorts[wish.sort]} value={wish.sort} options={SEARCH_SORTS.filter((s) => s !== 'NEAR' || wish.near).map((s) => ({ value: s, label: t.sorts[s] }))} onChange={(v) => change({ sort: v as SearchSort })} />
            </div>
          )}
          empty={
            <div className={`${styles.card} ${styles.none}`}>
              <Nothing icon={SEARCH} title={wish.near ? t.nearNone : t.none} sub={wish.near ? t.nearNoneSub : isNarrow(wish) ? t.noneSub : t.noneYet} />
              {isNarrow(wish) ? (
                <button type="button" className={styles.goFind} onClick={wish.near ? () => (here.stop(), change(nearOff)) : clear}>
                  {wish.near ? t.wholeCity : t.clear}
                </button>
              ) : (
                <Link href="/app/requirements/add" className={styles.goFind}>
                  {messages.help.need.add}
                </Link>
              )}
            </div>
          }
        />
      ) : null}
    </div>
  );
}
