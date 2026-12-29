'use client';

import { FEWEST_RATINGS } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import type { ShopStars } from '../../../components/vendor/shop-look';
import { ShopReviews } from '../../../components/vendor/ShopReviews';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import find from '../_find/Find.module.css';
import property from '../_property/Property.module.css';
import styles from './Services.module.css';
import { ShopStrip } from './ShopStrip';

/** "Ratings" of a vendor (P6 "Rating and review"; Phase 8.4): the same numbers as everybody sees, and why there are none yet. */
export function Ratings() {
  const { common, myRatings: t } = useMessages();
  const [reviews, setReviews] = useState<ShopStars | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<ShopStars>('/vendor/shop/stars');
    setFailed(!res.ok);
    if (res.ok) setReviews(res.data);
  }, []);
  useRefresh(load);
  if (!reviews) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={common.loading} />;
  if (reviews.n === 0)
    return (
      <EmptyState
        title={t.none}
        sub={t.noneSub}
        action={
          <Link href="/app/enquiries" className={find.goFind}>
            {t.go}
          </Link>
        }
      />
    );
  return (
    <div className={property.page}>
      <div className={styles.head}>
        <ShopStrip text={t.seen} />
      </div>
      <section className={`${property.card} ${property.part}`} aria-label={t.title}>
        {reviews.stars === null ? (
          <>
            <h2 className={property.partTitle}>{fill(t.fewTitle, { n: reviews.n, m: FEWEST_RATINGS })}</h2>
            <p className={property.nowText}>{fill(t.fewSub, { m: FEWEST_RATINGS })}</p>
          </>
        ) : (
          <ShopReviews reviews={reviews} />
        )}
      </section>
    </div>
  );
}
