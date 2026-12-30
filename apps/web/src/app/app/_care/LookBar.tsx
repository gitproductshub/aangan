'use client';

import { useEffect, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { LOOK_ONLY_EVENT } from '../../../lib/api';
import { endLook } from '../../../lib/look';
import bar from '../TestBar.module.css';
import styles from './Look.module.css';

const MINUTE = 60_000;

/** Over every screen while staff look at it as a member (rule 10 of Part 9): whose it is, how long still, and the way out. A change that was refused is said here. */
export function LookBar({ name, until, privateData }: { name: string; until: string; /** The private data of a broker is open too (V3-10). */ privateData?: true }) {
  const { look: t } = useMessages();
  const toast = useToast();
  const words = fill(privateData ? t.privateBar : t.bar, { n: name });
  const [left, setLeft] = useState(() => Date.parse(until) - Date.now());
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.parse(until) - Date.now();
      setLeft(now);
      if (now > 0) return;
      window.clearInterval(timer);
      void endLook(true);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  useEffect(() => {
    const say = () => toast(t.nothing);
    window.addEventListener(LOOK_ONLY_EVENT, say);
    return () => window.removeEventListener(LOOK_ONLY_EVENT, say);
  }, [toast, t]);
  return (
    <div className={bar.bar} role="region" aria-label={words}>
      <span className={`${bar.text} ${styles.who}`}>{words}</span>
      <span className={styles.left}>{fill(t.left, { m: Math.max(1, Math.ceil(left / MINUTE)) })}</span>
      <button
        type="button"
        className={bar.back}
        aria-label={t.stopLong}
        disabled={leaving}
        aria-busy={leaving}
        onClick={() => {
          setLeaving(true);
          void endLook();
        }}
      >
        <Icon path={ICON.close} size={14} strokeWidth={2.4} />
        <span className={styles.long}>{t.stopLong}</span>
        <span className={styles.short}>{t.stop}</span>
      </button>
    </div>
  );
}
