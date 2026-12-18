'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { installApp, useCanInstall } from '../lib/install';
import { Button } from './Button';
import styles from './InstallBanner.module.css';
import { usePreferences } from './PreferencesProvider';

const LATER_KEY = 'aangan_install_later';
const VISITS_KEY = 'aangan_visits';
/** "Later" hides the strip only for this long, then it comes back (owner, 18 Dec: fixed 4 minutes). */
const LATER_MS = 4 * 60_000;

/**
 * Asks a visitor on the public pages to install Aangan (Android Chrome offers the install; owner OK 17 Dec): a small strip,
 * not at once on the first visit (after 15 seconds), sooner on later visits. "Later" hides it for 4 minutes, then it comes
 * back (as long as the visitor is still on the site and has not installed). Never inside the
 * panel (Settings has its own card), never when the app is already installed or the browser cannot install.
 */
export function InstallBanner() {
  const { messages } = usePreferences();
  const t = messages.system;
  const canInstall = useCanInstall();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [hiddenAt, setHiddenAt] = useState<number | null>(null);

  useEffect(() => {
    let wait = 0;
    let visits = 1;
    try {
      // "Later" was tapped on an earlier page: the strip stays away until the 4 minutes are over.
      wait = Math.max(0, Number(localStorage.getItem(LATER_KEY) ?? 0) - Date.now());
      visits = Number(localStorage.getItem(VISITS_KEY) ?? 0) + 1;
      localStorage.setItem(VISITS_KEY, String(visits));
    } catch {
      /* private mode: show by the timer only */
    }
    const timer = window.setTimeout(() => setReady(true), Math.max(wait, visits > 1 ? 3_000 : 15_000));
    return () => window.clearTimeout(timer);
  }, []);

  // After "Later": the strip comes back by itself after 4 minutes.
  useEffect(() => {
    if (!hiddenAt) return;
    const timer = window.setTimeout(() => {
      setHiddenAt(null);
      setReady(true);
    }, LATER_MS);
    return () => window.clearTimeout(timer);
  }, [hiddenAt]);

  if (!ready || !canInstall || pathname.startsWith('/app')) return null;

  const later = () => {
    try {
      localStorage.setItem(LATER_KEY, String(Date.now() + LATER_MS));
    } catch {
      /* nothing to save */
    }
    setReady(false);
    setHiddenAt(Date.now());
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
