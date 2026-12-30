'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { LanguageSwitch } from '../../../components/LanguageSwitch';
import { BrandLogo } from '../../../components/BrandLogo';
import { useMessages, usePreferences } from '../../../components/PreferencesProvider';
import { ThemeMenu } from '../../../components/ThemeMenu';
import { useKeyboard } from '../../../lib/keyboard';
import styles from './Site.module.css';
import { SITE_ICON } from './site-icons';
import { listPath } from './site-links';

export const PLACES = [
  ['home', '/', SITE_ICON.home],
  ['properties', '/properties', SITE_ICON.building],
  ['explore', '/explore', SITE_ICON.compass],
  ['directory', '/directory', SITE_ICON.lines],
  ['about', '/about', SITE_ICON.info],
] as const;
/** The place of the website that is open; a property belongs to "Properties", a broker to "Directory". */
export function usePlace(): string {
  const path = usePathname();
  return path.startsWith('/property/') ? '/properties' : path.startsWith('/brokers/') ? '/directory' : path;
}
const current = (on: boolean) => (on ? 'page' : undefined);

/** Down the page the header of a computer goes away, up again it comes back; a phone keeps it. The arrow comes after a while. */
function useScrolled(): { hidden: boolean; far: boolean } {
  const [at, setAt] = useState({ hidden: false, far: false });
  useEffect(() => {
    let last = window.scrollY;
    const look = () => {
      const y = window.scrollY;
      const wide = window.innerWidth >= 900;
      const before = last;
      last = y;
      setAt((old) => {
        const hidden = !wide || y < 80 ? false : y > before + 4 ? true : y < before - 4 ? false : old.hidden;
        const far = y > (wide ? 120 : 400);
        return hidden === old.hidden && far === old.far ? old : { hidden, far };
      });
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, []);
  return at;
}

export function SiteHeader({ loggedIn }: { loggedIn: boolean }) {
  const { messages, brand } = usePreferences();
  const t = messages.site;
  const place = usePlace();
  const { hidden } = useScrolled();
  const add = (className: string) => (
    <Link href={listPath(loggedIn)} className={className}>
      <Icon path={SITE_ICON.plus} size={14} strokeWidth={2.6} />
      {t.listFree}
    </Link>
  );
  return (
    <header className={hidden ? `${styles.header} ${styles.away}` : styles.header}>
      <div className={`${styles.wrap} ${styles.headRow}`}>
        <Link href="/" className={styles.brand} aria-label={t.homeAria}>
          <BrandLogo high={38}>
            <span className={styles.logo}>
              <Icon path={SITE_ICON.home} size={21} />
            </span>
            <span className={styles.word}>{brand.name}</span>
          </BrandLogo>
        </Link>
        <nav className={styles.topNav} aria-label={t.menuAria}>
          {PLACES.map(([key, href]) => (
            <Link key={key} href={href} aria-current={current(place === href)}>
              {t.nav[key]}
            </Link>
          ))}
        </nav>
        <div className={styles.tools}>
          <LanguageSwitch size={38} />
          <ThemeMenu />
          {loggedIn ? null : (
            <Link href="/register" className={`${styles.go} ${styles.onWeb}`}>
              {t.register}
            </Link>
          )}
          {add(`${styles.go} ${styles.onWide}`)}
          <Link href={loggedIn ? '/app' : '/login'} className={`${styles.go} ${styles.onWeb}`}>
            {loggedIn ? t.panel : t.login}
          </Link>
        </div>
      </div>
      <div className={`${styles.wrap} ${styles.headGo}`}>
        {loggedIn ? null : <Link href="/register">{t.register}</Link>}
        {add('')}
        <Link href={loggedIn ? '/app' : '/login'}>{loggedIn ? t.panel : t.login}</Link>
      </div>
    </header>
  );
}

/** The end of the screen: the arrow back to the top and, on a phone, the five places. */
export function SiteBar() {
  const { site: t, common } = useMessages();
  const place = usePlace();
  const { far } = useScrolled();
  useKeyboard();
  return (
    <div className={styles.bar} data-site-bar>
      {far ? (
        <div className={styles.rail} data-site-rail>
          <button
            type="button"
            aria-label={common.backTop}
            onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}
          >
            <Icon path={ICON.arrowUp} size={21} strokeWidth={2.2} />
          </button>
        </div>
      ) : null}
      <nav className={styles.bottomNav} aria-label={t.menuAria}>
        {PLACES.map(([key, href, icon]) => (
          <Link key={key} href={href} aria-current={current(place === href)}>
            <span>
              <Icon path={icon} size={22} strokeWidth={1.9} />
            </span>
            {t.nav[key]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
