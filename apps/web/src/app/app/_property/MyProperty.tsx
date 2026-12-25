'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { AddText, Nothing } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import members from '../_admin/Members.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { DeleteDraft } from './DeleteDraft';
import styles from './Property.module.css';
import { PropertyCard } from './PropertyCard';
import { FORM_ICON, LISTING_STATES, type ListingLine, type ListingStatus, titleOf, wordsFor } from './property-types';
import { StillThere, useMySummary } from './StillThere';

type Tab = 'ALL' | ListingStatus;
/** Coming back from a property shows the same tab and page (this tab of the browser). */
let kept: { tab: Tab; place: Place } = { tab: 'ALL', place: FIRST };

/** "My property" (P5 Bechna): what the member has put up, as cards with the price first. */
export function MyProperty() {
  const { messages, locale } = usePreferences();
  const t = messages.property;
  const [view, setView] = useState(kept);
  const show = (next: typeof kept) => {
    kept = next;
    setView(next);
  };
  const { tab } = view;
  const list = useList<ListingLine>(`/my-listings${tab === 'ALL' ? '' : `?status=${tab}`}`, view.place, (place) => show({ tab, place }));
  const { items, pager } = list;
  const { summary, reload } = useMySummary();
  const again = async () => {
    await reload();
    void list.load();
  };
  const counts = summary?.counts;
  const all = counts && LISTING_STATES.reduce((n, s) => n + counts[s], 0);
  // Only what the member has, and the one that is open.
  const tabs: [Tab, string, number | undefined][] = [['ALL', messages.admin.all, all], ...LISTING_STATES.filter((s) => counts?.[s] || s === tab).map((s) => [s, s === 'SOLD' ? t.soldTab : t.status[s], counts?.[s]] as [Tab, string, number | undefined])];
  const add = (
    <Link href="/app/listings/add" className={control.add}>
      <AddText text={t.add} />
    </Link>
  );
  return (
    <div className={styles.mine}>
      <StillThere
        summary={summary}
        reload={again}
      />
      <div className={styles.head}>
        <div role="group" aria-label={t.show} className={`${members.tabs} ${styles.tabs}`}>
          {tabs.map(([value, label, n]) => (
            <button key={value} type="button" aria-pressed={value === tab} className={members.tab} onClick={() => show({ tab: value, place: FIRST })}>
              {label}
              {n === undefined ? null : <span className={members.tabCount}>{n}</span>}
            </button>
          ))}
        </div>
        {items?.length || tab !== 'ALL' ? add : null}
      </div>
      {!items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : items.length === 0 ? (
        <div className={`${styles.card} ${styles.none}`}>
          <Nothing icon={FORM_ICON.OTHER} title={tab === 'ALL' ? t.none : t.noneHere} sub={tab === 'ALL' ? t.noneSub : undefined} />
          {tab === 'ALL' ? add : null}
        </div>
      ) : (
        <>
          <div className={styles.countRow}>
            <p className={styles.count}>{fill(messages.pagination.showing, { a: pager.from, b: pager.to, n: pager.total })}</p>
            {summary?.most ? <p className={styles.places}>{fill(t.places, { n: summary.used, m: summary.most })}</p> : null}
          </div>
          <ul className={styles.items}>
            {items.map((l) => (
              <li key={l.id} className={styles.itemBox}>
                <PropertyCard listing={l} />
                {l.status === 'DRAFT' && l.helping?.state !== 'SENT' ? <DeleteDraft id={l.id} name={titleOf(l, wordsFor(t, l), locale)} className={styles.itemBin} onGone={again} /> : null}
              </li>
            ))}
          </ul>
          <div className={styles.listFoot}>
            <ListFooter {...pager} />
          </div>
        </>
      )}
    </div>
  );
}
