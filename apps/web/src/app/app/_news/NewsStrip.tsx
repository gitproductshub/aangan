'use client';

import { useEffect, useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { BELL } from '../../../lib/page-icons';
import { isPhone, neverAsked, pushOn } from '../../../lib/push';
import styles from './News.module.css';

const KEY = 'aangan-news-later';
/** "Later" is respected for so long. */
const LATER_MS = 14 * 86_400_000;
function said(): number {
  try {
    return Number(localStorage.getItem(KEY) ?? 0);
  } catch {
    return 0;
  }
}

/** Home: "Get news on this phone", until he says yes, no or later. Only this tap brings the question of the browser. */
export function NewsStrip({ push }: { push: string | undefined }) {
  const { messages, locale } = usePreferences();
  const t = messages.news;
  const toast = useToast();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setShow(neverAsked() && Date.now() - said() > LATER_MS), []);
  if (!show || !push) return null;
  const later = () => {
    setShow(false);
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      // Private window: asked again the next time.
    }
  };
  const on = async () => {
    setBusy(true);
    const done = await pushOn(push, locale);
    setBusy(false);
    if (done === 'NO') return later();
    setShow(false);
    toast(done === 'ON' ? t.isOn : done === 'BLOCKED' ? t.blocked : t.failed);
  };
  return (
    <section className={styles.strip} aria-label={t.strip}>
      <span className={styles.stripIcon}>
        <Icon path={BELL} size={20} strokeWidth={1.9} />
      </span>
      <div className={styles.stripText}>
        <p className={styles.stripTitle}>{isPhone() ? t.strip : t.stripComputer}</p>
        <p className={styles.stripSub}>{t.stripSub}</p>
      </div>
      <div className={styles.stripButtons}>
        <button type="button" className={styles.later} disabled={busy} onClick={later}>
          {t.later}
        </button>
        <button type="button" className={styles.yes} disabled={busy} onClick={() => void on()}>
          {t.turnOn}
        </button>
      </div>
    </section>
  );
}
