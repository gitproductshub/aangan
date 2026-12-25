'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import styles from './Explore.module.css';
import site from './Site.module.css';
import { PRO_ICONS, SITE_ICON, WANT_ICONS, WHY_ICONS } from './site-icons';
import { listPath, searchPath } from './site-links';

/** "Explore": why Aangan, what one can do here and what is in it for professionals (Website-LOCKED.dc.html). */
export function ExploreScreen({ loggedIn }: { loggedIn: boolean }) {
  const t = useMessages().site;
  const wants = [searchPath({ purpose: 'SELL' }), listPath(loggedIn), searchPath({ purpose: 'RENT' })];
  const next = <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />;
  const tick = <Icon path={SITE_ICON.tick} size={12} strokeWidth={3} />;
  return (
    <div className={`${site.wrap} ${site.page}`}>
      <section className={styles.why} aria-labelledby="why">
        <div className={styles.whyHead}>
          <span className={styles.whyMark}>
            <Icon path={SITE_ICON.shield} size={26} />
          </span>
          <span className={styles.whyPill}>
            <Icon path={SITE_ICON.shield} size={14} strokeWidth={2.2} />
            {t.nav.explore}
          </span>
          <h1 id="why">{t.whyTitle}</h1>
          <p>{t.whySub}</p>
          <div className={styles.tags}>
            {t.whyTags.map((tag) => (
              <span key={tag}>
                {tick}
                {tag}
              </span>
            ))}
          </div>
        </div>
        <ul className={styles.whyList}>
          {t.why.map(([label, sub], i) => (
            <li key={label}>
              <span className={styles.whyIcon}>
                <Icon path={WHY_ICONS[i] ?? ''} size={24} />
              </span>
              <div>
                <h2>{label}</h2>
                <p>{sub}</p>
              </div>
              <span className={styles.whyTick}>{tick}</span>
            </li>
          ))}
        </ul>
      </section>

      <h2 className={styles.title}>{t.wantTitle}</h2>
      <div className={styles.wants}>
        {t.wants.map(([label, sub], i) => (
          <Link key={label} href={wants[i] ?? '/'}>
            <span className={styles.wantIcon}>
              <Icon path={WANT_ICONS[i] ?? ''} size={26} strokeWidth={1.9} />
            </span>
            <span className={styles.wantText}>
              <strong>{label}</strong>
              <span>{sub}</span>
            </span>
            <span className={styles.wantGo}>
              <span>{t.start}</span>
              <span className={styles.next}>{next}</span>
            </span>
          </Link>
        ))}
      </div>

      <section className={styles.pro} aria-labelledby="pro">
        <div className={styles.proHead}>
          <span className={styles.proMark}>
            <Icon path={SITE_ICON.counter} size={28} strokeWidth={1.9} />
          </span>
          <h2 id="pro">{t.proTitle}</h2>
          <p>{t.proSub}</p>
          <Link href="/register" className={`${styles.join} ${styles.joinWeb}`}>
            {t.joinPro}
            {next}
          </Link>
        </div>
        <div className={styles.pros}>
          {t.pros.map(([label, sub], i) => (
            <Link key={label} href="/register">
              <span className={styles.proIcon}>
                <Icon path={PRO_ICONS[i] ?? ''} size={24} strokeWidth={1.9} />
              </span>
              <span className={styles.proText}>
                <strong>{label}</strong>
                <span>{sub}</span>
              </span>
              <span className={styles.next}>{next}</span>
            </Link>
          ))}
        </div>
        <Link href="/register" className={`${styles.join} ${styles.joinPhone}`}>
          {t.joinPro}
          {next}
        </Link>
      </section>
    </div>
  );
}
