import type { ReactNode } from 'react';
import { usePreferences } from '../PreferencesProvider';
import { Icon } from '../icons';
import { BrokerFace } from '../broker/BrokerFace';
import styles from './CompanyHead.module.css';

/** Whose company it is (Phase 7.1). */
export type CompanyRole = 'BUILDER' | 'DEVELOPER';

/** What everybody may know of a company (apps/api/src/builder/company-cards.ts). */
export interface CompanyCard {
  /** So many projects are up. */
  projects: number;
  id: string;
  role: CompanyRole;
  name: string;
  city: string | null;
  since: number;
  logo: string | null;
  /** Only with the badge. */
  rera: string | null;
}

const PIN = 'M9 11a3 3 0 1 0 6 0a3 3 0 0 0-6 0M17.657 16.657l-4.243 4.243a2 2 0 0 1-2.827 0l-4.244-4.243a8 8 0 1 1 11.314 0z';
const BUILDING = 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4';
const SHIELD = 'M12 3l7 3v5c0 4.6-2.9 8.2-7 10c-4.1-1.8-7-5.4-7-10V6zM9 12l2 2l4-4';

/** Banner, logo and name of the company of a builder or a developer: the same on the website and in the panel (Phase 6.1). `level` 1 = the heading of the page. */
export function CompanyHead({ role, name, city, logo, banner, verified, level = 1, blank, onBanner, onLogo }: { role: CompanyRole; name: string; city: string | null; logo: string | null; banner: string | null; verified: boolean; level?: 1 | 2; /** Stands there while the owner has written no name yet. */ blank?: string; /** Buttons of the owner. */ onBanner?: ReactNode; onLogo?: ReactNode }) {
  const { messages } = usePreferences();
  const t = messages.site.builders;
  const Name = level === 1 ? 'h1' : 'h2';
  return (
    <div className={styles.head}>
      <div className={styles.banner} data-empty={banner ? undefined : true}>
        {banner ? <img src={banner} alt="" /> : null}
        {onBanner ? <div className={styles.onBanner}>{onBanner}</div> : null}
      </div>
      <div className={styles.who}>
        <div className={styles.logoBox}>
          {name || logo ? (
            <BrokerFace name={name} photo={logo} className={styles.logo} />
          ) : (
            <span className={`${styles.logo} ${styles.noLogo}`}>
              <Icon path={BUILDING} size={42} strokeWidth={1.8} />
            </span>
          )}
        </div>
        <div className={styles.text}>
          <div className={styles.marks}>
            <span className={styles.role}>{t.roles[role]}</span>
            {verified ? (
              <span className={styles.verified}>
                <Icon path={SHIELD} size={15} strokeWidth={2.2} />
                {t.verified}
              </span>
            ) : null}
          </div>
          <Name id="company">{name || blank}</Name>
          {city ? (
            <p>
              <Icon path={PIN} size={16} />
              {city}
            </p>
          ) : null}
          {onLogo}
        </div>
      </div>
    </div>
  );
}
