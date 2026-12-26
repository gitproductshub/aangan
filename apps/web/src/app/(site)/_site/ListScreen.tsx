'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { type ListingPurpose, PAGE_SIZE, purposeFits, SEARCH_SORTS, type SearchSort } from '@aangan/validation';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { PropertyTile, Tiles } from '../../../components/property/PropertyTile';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { UnfinishedGuard } from '../../../components/UnfinishedGuard';
import { fill } from '../../../i18n/config';
import { priceText, rupees } from '../../../lib/money';
import { endUnfinished } from '../../../lib/unfinished';
import { moreAnswers } from '../../app/_find/find-types';
import { nameIn } from '../../app/_property/property-types';
import { useWhereIAm } from '../../app/_property/useWhereIAm';
import styles from './List.module.css';
import site from './Site.module.css';
import { FUNNEL } from './site-icons';
import { foundPath, mapPath, searchPath, type SitePage, type SiteSearch } from './site-links';
import type { SiteFound } from './site-types';
import { TypeStrip } from './TypeStrip';
import { useAnswer } from './useAnswer';

const SiteMap = dynamic(() => import('./SiteMap').then((m) => m.SiteMap), { ssr: false });
const FilterCard = dynamic(() => import('./FilterCard').then((m) => m.FilterCard), { ssr: false });

/** Search and list of the website (Website-LOCKED.dc.html; Phase 4.2). What is asked stands in the address of the page. */
export function ListScreen({ search, at, initial }: { search: SiteSearch; at: SitePage; initial: SiteFound | null }) {
  const { messages, locale } = usePreferences();
  const { site: t, find } = messages;
  const router = useRouter();
  const [going, start] = useTransition();
  const [filters, setFilters] = useState(false);
  // "Near me": the place of the phone, only while this page is open; the server gets it to about 100 m and keeps nothing.
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const where = useWhereIAm(({ lat, lng }) => {
    const [a, b] = [Math.round(lat * 1000) / 1000, Math.round(lng * 1000) / 1000];
    setHere((old) => (old && old.lat === a && old.lng === b ? old : { lat: a, lng: b }));
  });
  const ask = useRef(where.ask);
  ask.current = where.ask;
  const near = search.near !== undefined;
  useEffect(() => {
    if (near) ask.current();
  }, [near]);

  const found = near && here !== null;
  const { map = false } = search;
  const { data, failed, again } = useAnswer(found ? null : initial, foundPath(search, found || !near ? at : {}, here));
  const go = (next: SiteSearch, page?: SitePage) => start(() => (page ? router.push(searchPath(next, page)) : router.replace(searchPath(next), { scroll: false })));

  const types = data?.types ?? initial?.types ?? [];
  const kinds = types.filter((e) => purposeFits(search.purpose, e.form));
  const kind = types.find((e) => e.id === search.type);
  const pickPurpose = (purpose: ListingPurpose) => {
    // Another budget, and a kind that is never given on rent goes; the further answers fit only what they were asked for.
    const stays = kind && purposeFits(purpose, kind.form);
    go({ purpose, map: search.map, q: search.q, city: search.city, area: search.area, near: search.near, sort: search.sort, type: stays ? kind.id : undefined });
  };
  const pickType = (type?: string) => go({ ...search, type, more: {} });

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(at.page ?? 1, pages);
  const [first, last] = [data?.items[0], data?.items.at(-1)];
  const purposeWord = search.purpose === 'SELL' ? t.buy : t.rent;
  const money = (n: number) => (search.purpose === 'RENT' ? rupees(n) : priceText(n, t.money));
  const answers = moreAnswers(messages);
  const more = Object.entries(search.more ?? {}) as [keyof typeof answers, string | number | true][];
  // What was asked beside the buttons that show it themselves.
  const chosen = [
    search.q && `“${search.q}”`,
    !near && data?.area && nameIn(data.area, locale),
    !near && data?.city && nameIn(data.city, locale),
    search.min && fill(find.from, { p: money(search.min) }),
    search.max && fill(find.upTo, { p: money(search.max) }),
    ...more.map(([key, value]) => (key === 'road' ? messages.property.fields.road : answers[key].find(([v]) => v === value)?.[1])),
  ].filter(Boolean);
  const count = chosen.length;
  const line = near && !here ? (where.problem ? t.locOff : t.finding) : null;
  const sort: SearchSort = search.sort ?? (found ? 'NEAR' : 'NEW');

  return (
    <div className={`${site.wrap} ${site.page}`}>
      <div className={styles.heads}>
        <section className={styles.box}>
          <div className={styles.found}>
            <span className={styles.count}>{data ? total : '…'}</span>
            <div>
              <h1 aria-live="polite">{fill(found ? t.nearLabel : t.resLabel, { m: purposeWord })}</h1>
              {line ? <p>{line}</p> : null}
              {chosen.length ? <p>{chosen.join(' · ')}</p> : null}
            </div>
          </div>
          <hr />
          <div className={styles.pair}>
            <div role="group" aria-label={`${t.buy} / ${t.rent}`} className={styles.segment}>
              {(['SELL', 'RENT'] as const).map((p) => (
                <button key={p} type="button" aria-pressed={search.purpose === p} onClick={() => search.purpose !== p && pickPurpose(p)}>
                  {p === 'SELL' ? t.buy : t.rent}
                </button>
              ))}
            </div>
            <div role="group" aria-label={`${t.list} / ${t.map}`} className={styles.segment}>
              <button type="button" aria-pressed={!map} onClick={() => map && go({ ...search, map: undefined })}>
                {t.list}
              </button>
              <button type="button" aria-pressed={map} onClick={() => map || go({ ...search, map: true })}>
                {t.map}
              </button>
            </div>
          </div>
        </section>
        <section className={styles.box}>
          <div className={styles.order}>
            <label>
              <Icon path="M4 6h16M7 12h10M10 18h4" size={18} />
              {t.sort}
              <select data-field value={sort} onChange={(e) => go({ ...search, sort: e.target.value as SearchSort })}>
                {SEARCH_SORTS.filter((s) => s !== 'NEAR' || found).map((s) => (
                  <option key={s} value={s}>
                    {t.sorts[s]}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={styles.filters} aria-haspopup="dialog" onClick={() => setFilters(true)}>
              <Icon path={FUNNEL} size={17} />
              {count ? fill(find.moreOf, { n: count }) : find.more}
            </button>
          </div>
          <hr />
          <TypeStrip label={t.type} types={kinds} chosen={search.type} onPick={pickType} />
        </section>
      </div>
      {map && total ? (
        <SiteMap path={mapPath(search, here)} here={here} total={total} />
      ) : !data ? (
        <div className={styles.wait}>{failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>
      ) : (
        <div className={[data.items.length && styles.answers, going && styles.going].filter(Boolean).join(' ')} aria-busy={going}>
          {data.items.length ? (
            <Tiles>
              {data.items.map((l, i) => (
                <li key={l.id}>
                  <PropertyTile line={l} href={`/property/${l.id}`} eager={i < 2} />
                </li>
              ))}
            </Tiles>
          ) : (
            <div className={styles.none}>
              <p>{found ? find.nearNone : t.noneTitle}</p>
              <p>{found ? find.nearNoneSub : t.noneSub}</p>
              {count || near ? (
                <button type="button" onClick={() => go({ purpose: search.purpose, type: search.type, map: search.map })}>
                  {near ? find.wholeCity : find.clear}
                </button>
              ) : null}
            </div>
          )}
          {map ? null : (
            <nav aria-label={t.pages} className={styles.pager}>
              {page > 1 && first ? (
                <Link href={searchPath(search, page > 2 ? { page: page - 1, before: first.id } : {})} prefetch={false}>
                  <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
                  {t.prev}
                </Link>
              ) : (
                <button type="button" disabled>
                  <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
                  {t.prev}
                </button>
              )}
              <div>
                <p>{fill(t.pageOf, { a: page, b: pages })}</p>
                <span aria-hidden="true">
                  <span style={{ width: `${Math.round((page / pages) * 100)}%` }} />
                </span>
              </div>
              {page < pages && last ? (
                <Link href={searchPath(search, { page: page + 1, after: last.id })} prefetch={false}>
                  {t.next}
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
                </Link>
              ) : (
                <button type="button" disabled>
                  {t.next}
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
                </button>
              )}
            </nav>
          )}
        </div>
      )}
      {filters ? (
        <FilterCard
          search={search}
          kind={kind}
          onClose={() => setFilters(false)}
          onShow={(next) => {
            setFilters(false);
            void endUnfinished().then(() => go(next));
          }}
        />
      ) : null}
      <UnfinishedGuard />
    </div>
  );
}
