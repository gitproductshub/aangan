'use client';

import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import type { SupportContact } from '../../../lib/support-hours';
import styles from './About.module.css';
import { ContactCard } from './ContactCard';
import site from './Site.module.css';
import { SITE_ICON } from './site-icons';

/** "About Aangan", how it works and "Contact us" (Website-LOCKED.dc.html). */
export function AboutScreen({ contact }: { contact: SupportContact | null }) {
  const t = useMessages().site;
  return (
    <div className={`${site.wrap} ${site.page} ${styles.split}`}>
      <div>
        <section className={styles.about} aria-labelledby="about">
          <div className={styles.aboutHead}>
            <span className={styles.aboutMark}>
              <Icon path={SITE_ICON.home} size={27} />
            </span>
            <h1 id="about">{t.aboutTitle}</h1>
          </div>
          <p>{t.aboutText}</p>
        </section>
        <section className={styles.how} aria-labelledby="how">
          <div className={styles.howHead}>
            <span className={styles.howMark}>
              <Icon path={SITE_ICON.steps} size={22} />
            </span>
            <h2 id="how">{t.howTitle}</h2>
          </div>
          <ol>
            {t.how.map(([label, sub], i) => (
              <li key={label}>
                <span className={styles.number}>{i + 1}</span>
                <div>
                  <h3>{label}</h3>
                  <p>{sub}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <ContactCard initial={contact} />
    </div>
  );
}
