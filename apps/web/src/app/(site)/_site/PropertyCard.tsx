'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { priceText, rupees } from '../../../lib/money';
import { nameIn, placeOf, sizeText, titleOf } from '../../app/_property/property-types';
import styles from './Site.module.css';
import { kindIcon, SITE_ICON } from './site-icons';
import type { SiteLine } from './site-types';

/** One property as everybody sees it (Website-LOCKED.dc.html). */
export function PropertyCard({ line, eager = false }: { line: SiteLine; eager?: boolean }) {
  const { messages, locale } = usePreferences();
  const { site: t, property } = messages;
  // The photo does not come (its link is over, no internet): the picture of its kind.
  const [gone, setGone] = useState(false);
  // It may have failed before this page could listen.
  const broken = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0) setGone(true);
  }, []);
  const area = line.area && nameIn(line.area, locale);
  const size = line.size ? sizeText(line.size, line.unit, property) : null;
  const facts = [line.bhk ? fill(property.bhkOf, { n: line.bhk }) : null, size].filter(Boolean).join(' · ');
  const price = line.price && (line.purpose === 'RENT' ? fill(t.aMonth, { p: rupees(line.price) }) : priceText(line.price, t.money));
  const by = line.by === 'STAFF' || line.by === 'SUPER_ADMIN' ? 'AANGAN' : line.by;
  return (
    <Link href={`/property/${line.id}`} className={styles.card} prefetch={false}>
      <span className={styles.picture}>
        {line.cover && !gone ? <img src={line.cover} alt="" loading={eager ? 'eager' : 'lazy'} ref={broken} onError={() => setGone(true)} /> : <Icon path={kindIcon(line.typeId, line.form)} size={44} strokeWidth={1.4} />}
        <span className={styles.badge}>{line.purpose === 'RENT' ? t.forRent : t.forSale}</span>
      </span>
      <span className={styles.cardBody}>
        <span className={styles.cardTop}>
          <span>{[titleOf(line, property, locale), area].filter(Boolean).join(', ')}</span>
          {price ? <span className={styles.price}>{price}</span> : null}
        </span>
        <span className={styles.place}>{placeOf(line, locale)}</span>
        <span className={styles.cardLine} />
        <span className={styles.facts}>
          <span>{facts}</span>
          {by ? <span className={styles.by}>{t.listedBy[by]}</span> : null}
        </span>
        <span className={styles.view}>
          <span>
            <Icon path={SITE_ICON.eye} size={16} strokeWidth={2.2} />
            <span className={styles.onPhone}>{t.viewDetails}</span>
            <span className={styles.onWebText}>{t.viewDetailsWeb}</span>
          </span>
          <span className={styles.round}>
            <Icon path={ICON.chevronRight} size={14} strokeWidth={2.6} />
          </span>
        </span>
      </span>
    </Link>
  );
}
