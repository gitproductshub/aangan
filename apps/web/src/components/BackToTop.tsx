'use client';

import { useEffect, useState } from 'react';
import styles from './BackToTop.module.css';
import { Icon, ICON } from './icons';
import { useMessages } from './PreferencesProvider';

/** Shows an arrow after the page is scrolled 300px down; tap goes back to the top (Common p4). `floating`: beside the panel's bottom bar on a phone, in its own place. */
export function BackToTop({ floating }: { floating?: boolean }) {
  const label = useMessages().common.backTop;
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow((window.scrollY || document.documentElement.scrollTop || 0) > 300);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!show) return null;
  return (
    <div className={floating ? `${styles.holder} ${styles.floating}` : styles.holder}>
      <div className={styles.rail}>
        <button
          type="button"
          className={styles.button}
          aria-label={label}
          onClick={() => {
            const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
          }}
        >
          <Icon path={ICON.arrowUp} size={21} strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
