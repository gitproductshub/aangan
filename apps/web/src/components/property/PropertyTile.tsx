'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { SITE_ICON, kindIcon } from '../../app/(site)/_site/site-icons';
import { headOf, listerOf, placeOf, sizeText, wordsFor } from '../../app/app/_property/property-types';
import { fill } from '../../i18n/config';
import { priceText, rupees } from '../../lib/money';
import { Icon, ICON } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import { Photo } from './Photo';
import type { TileLine } from './property-look';
import styles from './Tile.module.css';

/**
 * The short card of a property (Website-LOCKED.dc.html): the same on the website and in the panel of every role (owner rule 26/12/2026). A panel
 * only adds the heart in the corner (`corner`), how an own property stands (`state`) and other words at the end (`pill`).
 */
export function PropertyTile({ line, href, eager = false, corner, state, pill, note }: { line: TileLine; /** Left out = there is no page to open (what a demo sees of the network). */ href?: string; /** On the first screen: its photo is not loaded late. */ eager?: boolean; corner?: ReactNode; state?: ReactNode; pill?: string; /** Stands there as long as the size is not known. */ note?: string }) {
  const { messages, locale } = usePreferences();
  const { site: t, property } = messages;
  const kind = <Icon path={kindIcon(line.typeId, line.form)} size={44} strokeWidth={1.4} />;
  const size = line.size ? sizeText(line.size, line.unit, property) : null;
  const facts = [line.bhk ? fill(property.bhkOf, { n: line.bhk }) : null, size].filter(Boolean).join(' · ');
  const price = line.price && (line.purpose === 'RENT' ? fill(t.aMonth, { p: rupees(line.price) }) : priceText(line.price, t.money));
  const by = listerOf(line.by);
  const last = pill ?? (by && t.listedBy[by]);
  const { away } = line;
  const inside = (
    <>
      <span className={styles.picture}>
        {line.cover ? <Photo src={line.cover} first={eager} instead={kind} /> : kind}
        <span className={line.sold ? `${styles.badge} ${styles.sold}` : styles.badge}>{line.sold ? wordsFor(property, line).status.SOLD : line.purpose === 'RENT' ? t.forRent : t.forSale}</span>
        {state ? <span className={styles.state}>{state}</span> : null}
      </span>
      <span className={styles.cardBody}>
        <span className={styles.cardTop}>
          <span>{headOf(line, messages, locale)}</span>
          {price ? <span className={styles.price}>{price}</span> : null}
        </span>
        <span className={styles.place}>
          {placeOf(line, locale) || property.noPlace}
          {away === undefined ? null : (
            <>
              {' · '}
              <b>{fill(messages.find.away, { n: away < 10 ? Math.max(0.5, away) : Math.round(away) })}</b>
            </>
          )}
        </span>
        <span className={styles.cardLine} />
        <span className={styles.facts}>
          <span>{facts || note}</span>
          {last ? <span className={styles.by}>{last}</span> : null}
        </span>
        {href ? <span className={styles.view}>
          <span>
            <Icon path={SITE_ICON.eye} size={16} strokeWidth={2.2} />
            <span className={styles.onPhone}>{t.viewDetails}</span>
            <span className={styles.onWebText}>{t.viewDetailsWeb}</span>
          </span>
          <span className={styles.round}>
            <Icon path={ICON.chevronRight} size={14} strokeWidth={2.6} />
          </span>
        </span> : null}
      </span>
    </>
  );
  const card = href ? (
    <Link href={href} className={styles.card} prefetch={false}>
      {inside}
    </Link>
  ) : (
    <div className={styles.card}>{inside}</div>
  );
  return corner ? (
    <div className={styles.box}>
      {card}
      <div className={styles.corner}>{corner}</div>
    </div>
  ) : (
    card
  );
}

/** Cards beside each other, each one in its own `<li>`. `panel`: there the menu takes some of the width. */
export function Tiles({ panel = false, children }: { panel?: boolean; children: ReactNode }) {
  return <ul className={panel ? `${styles.cards} ${styles.panel}` : styles.cards}>{children}</ul>;
}
