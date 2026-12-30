'use client';

import { FEWEST_RATINGS } from '@aangan/validation';
import { fill } from '../../i18n/config';
import { dateText } from '../../lib/date';
import { STAR } from '../../lib/page-icons';
import { Icon } from '../icons';
import { useMessages } from '../PreferencesProvider';
import type { ShopStars } from './shop-look';
import styles from './ShopReviews.module.css';

/** What customers say of a shop (P6 "Rating and review"; Phase 8.4): the average, how many gave each number of stars, and the ready words. */
export function ShopReviews({ reviews: { n, stars, spread, points, words = [] } }: { reviews: ShopStars }) {
  const t = useMessages().site.vendors;
  if (stars === null) return <p className={styles.few}>{n === 0 ? t.saidNone : fill(t.saidFew, { n, m: FEWEST_RATINGS })}</p>;
  return (
    <div className={styles.box}>
      <div className={styles.all}>
        <b>{stars.toFixed(1)}</b>
        <span role="img" aria-label={fill(t.stars, { s: stars })} className={styles.row}>
          {[1, 2, 3, 4, 5].map((k) => (
            <Icon key={k} path={STAR} size={18} strokeWidth={1.6} className={k <= Math.round(stars) ? styles.on : styles.off} />
          ))}
        </span>
        <span>{fill(t.ratings, { n })}</span>
      </div>
      <ul className={styles.bars}>
        {[5, 4, 3, 2, 1].map((k) => {
          const those = spread[k - 1] ?? 0;
          return (
            <li key={k} aria-label={fill(t.starsOf, { k, n: those })}>
              <span aria-hidden="true">
                {k}
                <Icon path={STAR} size={13} className={styles.on} />
              </span>
              <i aria-hidden="true">
                <i style={{ width: `${(those / n) * 100}%` }} />
              </i>
              <span aria-hidden="true">{those}</span>
            </li>
          );
        })}
      </ul>
      {points.length ? (
        <ul className={styles.words}>
          {points.map((p) => (
            <li key={p.point}>
              {t.points[p.point]}
              <b>{p.n}</b>
            </li>
          ))}
        </ul>
      ) : null}
      {words.length ? (
        <div className={styles.own}>
          <h3>{t.ownWords}</h3>
          <ul>
            {words.map((w) => (
              <li key={`${w.at} ${w.text}`}>
                <p>{w.text}</p>
                <time dateTime={w.at}>{dateText(w.at)}</time>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
