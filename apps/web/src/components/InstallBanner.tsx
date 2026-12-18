'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { installApp, useCanInstall } from '../lib/install';
import { Button } from './Button';
import styles from './InstallBanner.module.css';
import { usePreferences } from './PreferencesProvider';

const LATER_KEY = 'aangan_install_later';
const VISITS_KEY = 'aangan_visits';
const LATER_DAYS = 7;

/**
 * Asks a visitor on the public pages to install Aangan (Android Chrome offers the install; owner OK 17 Dec): a small strip,
 * not at once on the first visit (after 15 seconds), sooner on later visits. "Later" hides it for 7 days. Never inside the
 * panel (Settings has its own card), never when the app is already installed or the browser cannot install.
 */
export function InstallBanner() {
  const { messages } = usePreferences();
  const t = messages.system;
  const canInstall = useCanInstall();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let hidden = false;
    let visits = 1;
    try {
      const until = Number(localStorage.getItem(LATER_KEY) ?? 0);
      hidden = Date.now() < until;
      visits = Number(localStorage.getItem(VISITS_KEY) ?? 0) + 1;
      localStorage.setItem(VISITS_KEY, String(visits));
    } catch {
      /* private mode: show by the timer only */
    }
    if (hidden) return;
    const timer = window.setTimeout(() => setReady(true), visits > 1 ? 3_000 : 15_000);
    return () => window.clearTimeout(timer);
  }, []);

  if (!ready || !canInstall || pathname.startsWith('/app')) return null;

  const later = () => {
    try {
      localStorage.setItem(LATER_KEY, String(Date.now() + LATER_DAYS * 24 * 60 * 60_000));
    } catch {
      /* nothing to save */
    }
    setReady(false);
  };

  return (
    <div className={styles.bar} role="region" aria-label={t.installTitle}>
      <div className={styles.text}>
        <p className={styles.title}>{t.installTitle}</p>
        <p className={styles.sub}>{t.installSub}</p>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.later} onClick={later}>
          {t.installLater}
        </button>
        <Button size="md" onClick={() => void installApp()}>
          {t.installButton}
        </Button>
      </div>
    </div>
  );
}
