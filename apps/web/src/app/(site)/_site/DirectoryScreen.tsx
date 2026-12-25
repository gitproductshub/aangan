'use client';

import { useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import styles from './Site.module.css';
import { SITE_ICON } from './site-icons';

/** Builders, brokers and vendors: their profiles come with their panels (Parts 5, 6 and 8). */
export function DirectoryScreen() {
  const { site: t, common } = useMessages();
  const [tab, setTab] = useState(0);
  return (
    <div className={`${styles.wrap} ${styles.page}`}>
      <section className={styles.dir} aria-labelledby="directory">
        <div className={styles.dirHead}>
          <span className={styles.dirMark}>
            <Icon path={SITE_ICON.building} size={28} strokeWidth={1.9} />
          </span>
          <div>
            <h1 id="directory">{t.dirTitle}</h1>
            <p>{t.dirSub}</p>
          </div>
        </div>
        <div className={styles.dirTabs}>
          <div role="group" aria-label={t.dirTitle} className={styles.segment}>
            {t.dirTabs.map((label, i) => (
              <button key={label} type="button" aria-pressed={tab === i} onClick={() => setTab(i)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>
      <div className={styles.dirList}>
        <EmptyState title={`${t.dirTabs[tab]}: ${common.comingSoon}`} sub={t.soonDir} />
      </div>
    </div>
  );
}
