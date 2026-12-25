'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { LIMITS, type ListingPurpose, purposeFits } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { nameIn } from '../../app/_property/property-types';
import styles from './Site.module.css';
import { SITE_ICON } from './site-icons';
import { BUDGETS, NEAR_START, searchPath } from './site-links';
import type { SiteType } from './site-types';

/** The search box of the start page: buy or rent, where, what kind and for how much. */
export function SearchBox({ types }: { types: SiteType[] }) {
  const { messages, locale } = usePreferences();
  const t = messages.site;
  const router = useRouter();
  const [purpose, setPurpose] = useState<ListingPurpose>('SELL');
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [budget, setBudget] = useState(0);
  // Land and the like are never given on rent.
  const kinds = types.filter((e) => purposeFits(purpose, e.form));
  const kind = kinds.some((e) => e.id === type) ? type : '';
  const pick = (next: ListingPurpose) => {
    setPurpose(next);
    setBudget(0);
  };
  const go = (e: FormEvent) => {
    e.preventDefault();
    const [min, max] = BUDGETS[purpose][budget] ?? [null, null];
    router.push(searchPath({ purpose, q: q.trim(), type: kind, min: min ?? undefined, max: max ?? undefined }));
  };
  return (
    <form className={styles.search} onSubmit={go} role="search">
      <div className={styles.searchHead}>
        <h1>{t.heroTitle}</h1>
        <div role="group" aria-label={`${t.buy} / ${t.rent}`} className={styles.segment}>
          <button type="button" aria-pressed={purpose === 'SELL'} onClick={() => pick('SELL')}>
            {t.buy}
          </button>
          <button type="button" aria-pressed={purpose === 'RENT'} onClick={() => pick('RENT')}>
            {t.rent}
          </button>
          <Link href={searchPath({ purpose, near: NEAR_START })} aria-label={t.nearAria} className={styles.near} prefetch={false}>
            <Icon path={SITE_ICON.pin} size={16} strokeWidth={2.2} />
            {t.near}
          </Link>
        </div>
      </div>
      <div className={styles.searchFields}>
        <label>
          {t.where}
          <input data-field type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.wherePh} maxLength={LIMITS.search} autoComplete="off" enterKeyHint="search" />
        </label>
        <label>
          {t.type}
          <select data-field value={kind} onChange={(e) => setType(e.target.value)}>
            <option value="">{t.allTypes}</option>
            {kinds.map((e) => (
              <option key={e.id} value={e.id}>
                {nameIn(e, locale)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.budget}
          <select data-field value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
            {t.budgets[purpose].map((words, i) => (
              <option key={words} value={i}>
                {words}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={styles.searchGo}>
          <Icon path={SITE_ICON.search} size={18} strokeWidth={2.4} />
          {t.search}
        </button>
      </div>
    </form>
  );
}
