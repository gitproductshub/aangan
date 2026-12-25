'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './BackToTop.module.css';
import { Icon, ICON } from './icons';
import { useMessages } from './PreferencesProvider';

/** Less than this to scroll: no arrow needed. */
const LONG = 300;

/**
 * The arrow back to the top (Common p4). It has a row of its own at the end of the page, after everything else and above the panel's bottom
 * bar, so it never lies on anything (owner, 25/12/2026). Only on a page that is long.
 */
export function BackToTop() {
  const label = useMessages().common.backTop;
  const [show, setShow] = useState(false);
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Without its own row: else the row itself could make the page long.
    const look = () => setShow(document.documentElement.scrollHeight - window.innerHeight - (row.current?.offsetHeight ?? 0) > LONG);
    look();
    window.addEventListener('resize', look);
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(look);
    watch?.observe(document.body);
    return () => {
      window.removeEventListener('resize', look);
      watch?.disconnect();
    };
  }, []);

  if (!show) return null;
  return (
    <div ref={row} className={styles.row}>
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
  );
}
