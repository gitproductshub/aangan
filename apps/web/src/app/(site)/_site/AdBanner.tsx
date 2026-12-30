'use client';

import Link from 'next/link';
import { type ReactNode, useEffect, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { useMessages, usePreferences } from '../../../components/PreferencesProvider';
import { Photo } from '../../../components/property/Photo';
import { fill } from '../../../i18n/config';
import { MEGAPHONE } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import styles from './AdBanner.module.css';
import { type AdCta, ctaOf } from './ad-link';
import type { SiteAd } from './site-types';

const EVERY_MS = 5000;
/** The photos after the first one come when the page itself is there. */
const LATER_MS = 2500;
const SWIPE_PX = 40;
const PLACE = 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5';
const RUPEE = 'M6 4h12M6 9h12M14 20L7 13h2a4 4 0 0 0 0-9';
const TICK = 'M5 12l5 5l10-10';

/** What one slide shows. `own`: Aangan's own, without a photo. No `link` = only to look at (the preview of Super Admin). */
export type Slide = Omit<SiteAd, 'id' | 'photo' | 'link'> & { photo: ReactNode; link?: string; word: AdCta; own?: boolean };

/** One ad as in Website-LOCKED.dc.html; what Super Admin left empty is not there. The preview of his form is the same one. */
export function AdSlide({ slide: { kind, title, line, by, place, price, link, word, photo, own }, count, active = true }: { slide: Slide; count?: string; active?: boolean }) {
  const t = useMessages().site.ad;
  const cta = (
    <>
      {own ? t.book : t.go[word]}
      <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
    </>
  );
  return (
    <div className={`${styles.slide} ${own ? styles.own : ''}`} data-active={active} aria-hidden={!active}>
      <div className={styles.photo}>{photo}</div>
      <div className={styles.words}>
        <div className={styles.top}>
          <span className={styles.tag}>{`${t.label} · ${t.of[kind]}`}</span>
          {count ? <span className={styles.count}>{count}</span> : null}
        </div>
        <h2 className={styles.title}>{title}</h2>
        {line ? <p className={styles.line}>{line}</p> : null}
        {place || price ? (
          <div className={styles.facts}>
            {place ? (
              <span className={styles.place}>
                <span>
                  <Icon path={PLACE} size={20} strokeWidth={2} />
                </span>
                <b>{place}</b>
              </span>
            ) : null}
            {price ? (
              <span className={styles.price}>
                <span>
                  <Icon path={RUPEE} size={20} strokeWidth={2} />
                </span>
                <b>{price}</b>
              </span>
            ) : null}
          </div>
        ) : null}
        <div className={styles.end}>
          {by ? (
            <span className={styles.by}>
              <span aria-hidden="true">{initials(by)}</span>
              <b>{by}</b>
              {own ? (
                <span className={styles.tick} aria-hidden="true">
                  <Icon path={TICK} size={12} strokeWidth={3} />
                </span>
              ) : null}
            </span>
          ) : null}
          {link === undefined ? (
            <span className={styles.go}>{cta}</span>
          ) : link.startsWith('/') ? (
            <Link href={link} className={styles.go} prefetch={false}>
              {cta}
            </Link>
          ) : (
            <a href={link} className={styles.go} target="_blank" rel="noopener nofollow sponsored">
              {cta}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The ad banner on top of Home (owner, 28/12/2026): the ads of Super Admin in his order and, always the last one, "Advertise your property here".
 * The next one every 5 seconds; not while somebody is on it, looks at another tab or asked his phone for less movement.
 */
export function AdBanner({ ads }: { ads: SiteAd[] }) {
  const { messages, brand } = usePreferences();
  const t = messages.site.ad;
  const [chosen, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [later, setLater] = useState(false);
  const [from, setFrom] = useState<number | null>(null);
  const many = ads.length + 1;
  // An ad was switched off meanwhile.
  const at = chosen % many;
  useEffect(() => {
    const timer = setTimeout(() => setLater(true), LATER_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (many < 2 || held || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      if (!document.hidden) setAt((at + 1) % many);
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [at, many, held]);
  const count = (i: number) => (many > 1 ? `${i + 1} / ${many}` : undefined);
  return (
    <section
      className={`${styles.banner} ${styles.site}`}
      aria-label={t.label}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      onTouchStart={(e) => setFrom(e.touches[0]?.clientX ?? null)}
      onTouchEnd={(e) => {
        const way = (e.changedTouches[0]?.clientX ?? 0) - (from ?? 0);
        if (from !== null && Math.abs(way) > SWIPE_PX) setAt((at + (way < 0 ? 1 : many - 1)) % many);
        setFrom(null);
      }}
    >
      {many > 1 ? (
        <div className={styles.bars}>
          <div>
            {Array.from({ length: many }, (_, i) => (
              <button key={ads[i]?.id ?? 'own'} type="button" aria-label={fill(t.pick, { n: i + 1 })} aria-pressed={i === at} data-past={i <= at} onClick={() => setAt(i)} />
            ))}
          </div>
        </div>
      ) : null}
      <div className={styles.slides}>
        {ads.map(({ photo, ...ad }, i) => (
          <AdSlide key={ad.id} count={count(i)} active={i === at} slide={{ ...ad, word: ctaOf(ad.link), photo: i === 0 || i === at || later ? <Photo src={photo.small} wide={photo.big} first={i === 0} instead={<Icon path={MEGAPHONE} size={60} strokeWidth={1.2} />} /> : null }} />
        ))}
        <AdSlide
          count={count(ads.length)}
          active={at === ads.length}
          slide={{ own: true, kind: 'AANGAN', title: t.ownTitle, line: t.ownLine, by: `${brand.name} Ads`, place: t.ownPlace, price: t.ownPrice, link: '/about#contact', word: 'more', photo: <Icon path={MEGAPHONE} size={60} strokeWidth={1.2} /> }}
        />
      </div>
    </section>
  );
}
