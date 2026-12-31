'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { BrandLogo } from '../../../components/BrandLogo';
import { SocialLinks } from '../../../components/SocialLinks';
import { usePreferences } from '../../../components/PreferencesProvider';
import { installApp, useCanInstall } from '../../../lib/install';
import { siteHours, type SupportContact } from '../../../lib/support-hours';
import styles from './Site.module.css';
import { SITE_ICON } from './site-icons';
import { PLACES, usePlace } from './SiteHeader';
import { listPath } from './site-links';

/** The end of the page on a computer; a phone has its bar instead (Website-LOCKED.dc.html). */
export function SiteFooter({ loggedIn, contact }: { loggedIn: boolean; contact: SupportContact | null }) {
  const { messages, locale, brand } = usePreferences();
  const { site: t, supportHours } = messages;
  const place = usePlace();
  const canInstall = useCanInstall();
  return (
    <footer className={styles.footer}>
      <div className={`${styles.wrap} ${styles.foot}`}>
        <div>
          <p className={styles.footBrand}>
            <BrandLogo high={34}>
              <span className={styles.logo}>
                <Icon path={SITE_ICON.home} size={19} />
              </span>
              {brand.name}
            </BrandLogo>
          </p>
          {brand.tagline ? <p className={styles.footTag}>{brand.tagline}</p> : null}
          <p className={styles.footLine}>{t.footerLine}</p>
          <div className={styles.footReach}>
            {brand.email ? <a href={`mailto:${brand.email}`}>{brand.email}</a> : null}
            <SocialLinks />
          </div>
        </div>
        <nav className={styles.footLinks} aria-label={t.nav.explore}>
          <p>{t.nav.explore}</p>
          {PLACES.map(([key, href]) => (
            <Link key={key} href={href} aria-current={place === href ? 'page' : undefined}>
              {t.nav[key]}
            </Link>
          ))}
          <Link href="/events" prefetch={false} aria-current={place === '/events' ? 'page' : undefined}>
            {t.program.title}
          </Link>
        </nav>
        <nav className={styles.footLinks} aria-label={t.company}>
          <p>{t.company}</p>
          <Link href="/about" aria-current={place === '/about' ? 'page' : undefined}>
            {t.aboutTitle}
          </Link>
          <Link href="/about#contact">{t.contactTitle}</Link>
          <Link href="/privacy">{t.privacy}</Link>
          <Link href="/terms">{t.terms}</Link>
          {canInstall ? (
            <button type="button" onClick={() => void installApp()}>
              <Icon path={SITE_ICON.phone} size={16} />
              {t.installApp}
            </button>
          ) : null}
        </nav>
        <div className={styles.footCard}>
          <p>{t.contactTitle}</p>
          {contact?.phone || contact?.whatsapp ? (
            <span className={styles.footTime}>
              <Icon path={SITE_ICON.clock} size={16} />
              {siteHours(supportHours, t.supportShort, contact, locale, 'short')}
            </span>
          ) : null}
          <Link href={listPath(loggedIn)} className={styles.footGo}>
            {t.listFree}
            <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
          </Link>
        </div>
      </div>
      <div className={styles.wrap}>
        <p className={styles.rights}>
          © {new Date().getFullYear()} {brand.name}. {t.rights}
        </p>
      </div>
    </footer>
  );
}
