'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { priceText, rupees } from '../../../lib/money';
import { useBackCloses } from '../../../lib/unfinished';
import { useScrollLock } from '../../../lib/useScrollLock';
import { placeOf, titleOf } from '../../app/_property/property-types';
import { kindIcon, SITE_ICON } from './site-icons';
import styles from './SiteMap.module.css';
import type { SitePin } from './site-types';

/** The properties of one place of the map. It only shows something: Back closes it. */
export function SpotCard({ items, onClose }: { items: SitePin[]; onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const { site: t, property } = messages;
  const box = useRef<HTMLElement>(null);
  useScrollLock();
  useBackCloses(true, onClose);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
    // Once per opening; onClose only writes state.
  }, []);
  const title = fill(t.pins, { n: items.length });
  return (
    <div className={styles.backdrop}>
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={styles.card}>
        <div className={styles.head}>
          <span className={styles.mark} aria-hidden="true">
            <Icon path={SITE_ICON.pin} size={20} />
          </span>
          <div>
            <h2>{title}</h2>
            <p>{t.mapNote}</p>
          </div>
          <button type="button" className={styles.close} aria-label={messages.common.close} onClick={onClose}>
            <Icon path={ICON.close} size={20} strokeWidth={2.2} />
          </button>
        </div>
        <ul className={styles.lines}>
          {items.map((l) => (
            <li key={l.id}>
              <Link href={`/property/${l.id}`} prefetch={false}>
                <span className={styles.mark} aria-hidden="true">
                  <Icon path={kindIcon(l.typeId, l.form)} size={20} />
                </span>
                <span className={styles.text}>
                  <span>{titleOf(l, property, locale)}</span>
                  <span>{placeOf(l, locale)}</span>
                </span>
                {l.price ? <span className={styles.price}>{l.purpose === 'RENT' ? fill(t.aMonth, { p: rupees(l.price) }) : priceText(l.price, t.money)}</span> : null}
                <span className={styles.round} aria-hidden="true">
                  <Icon path={ICON.chevronRight} size={14} strokeWidth={2.6} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
