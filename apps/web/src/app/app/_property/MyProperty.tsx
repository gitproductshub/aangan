'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { AddText, ControlTabs, Nothing } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import styles from './Property.module.css';
import { PropertyCard } from './PropertyCard';
import { FORM_ICON, type ListingLine, type ListingStatus } from './property-types';

type Tab = 'ALL' | ListingStatus;
/** Coming back from a property shows the same tab and page (this tab of the browser). */
let kept: { tab: Tab; place: Place } = { tab: 'ALL', place: FIRST };

/** "My property" (P5 Bechna): what the member has put up, as cards with the price first. */
export function MyProperty() {
  const messages = useMessages();
  const t = messages.property;
  const [view, setView] = useState(kept);
  const show = (next: typeof kept) => {
    kept = next;
    setView(next);
  };
  const { tab } = view;
  const list = useList<ListingLine>(`/my-listings${tab === 'ALL' ? '' : `?status=${tab}`}`, view.place, (place) => show({ tab, place }));
  const { items, pager } = list;
  const add = (
    <Link href="/app/listings/add" className={control.add}>
      <AddText text={t.add} />
    </Link>
  );
  return (
    <div className={styles.mine}>
      <div className={styles.head}>
        <ControlTabs
          label={t.show}
          value={tab}
          options={[
            { value: 'ALL', label: messages.admin.all },
            { value: 'DRAFT', label: t.status.DRAFT },
            { value: 'WAITING', label: t.status.WAITING },
          ]}
          onChange={(next) => show({ tab: next, place: FIRST })}
        />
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
          <p className={styles.count}>{fill(messages.pagination.showing, { a: pager.from, b: pager.to, n: pager.total })}</p>
          <ul className={styles.items}>
            {items.map((l) => (
              <li key={l.id}>
                <PropertyCard listing={l} />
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
