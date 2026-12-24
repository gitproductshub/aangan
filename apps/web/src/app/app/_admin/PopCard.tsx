'use client';

import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { useUnfinished } from '../../../lib/unfinished';
import { useScrollLock } from '../../../lib/useScrollLock';
import styles from './PopCard.module.css';

const GAP = 10;

/**
 * A small card that belongs to one button (design-reference/superadmin-dashboard, photos 2, 4 and 7): on a computer right
 * under that button, on a phone in the middle with the page dark behind it. `begun`: something is typed or chosen and not
 * saved yet, so Back asks first and a tap beside the card does nothing.
 */
export function PopCard({ title, count, head = true, wide, anchor, side = 'left', begun, onClose, children }: { title: string; count?: number; head?: boolean; wide: boolean; anchor: RefObject<HTMLElement | null>; side?: 'left' | 'right'; begun: boolean; onClose: () => void; children: ReactNode }) {
  const close = useMessages().common.close;
  const box = useRef<HTMLElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useScrollLock();
  useUnfinished(true, onClose, { over: !begun });
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    (box.current?.querySelector<HTMLElement>('input') ?? box.current)?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useLayoutEffect(() => {
    if (!wide) return;
    const put = () => {
      const from = anchor.current?.getBoundingClientRect();
      const own = box.current;
      if (!from || !own) return;
      const [width, height] = [own.offsetWidth, own.offsetHeight];
      // Never further left than the white card the button stands in.
      const left = side === 'left' ? from.left : Math.max(from.right - width, anchor.current?.closest('section')?.getBoundingClientRect().left ?? 0);
      const [under, over] = [from.bottom + GAP, from.top - GAP - height];
      const lowest = window.innerHeight - height - GAP;
      setPlace({
        left: Math.max(GAP, Math.min(left, window.innerWidth - width - GAP)),
        top: under <= lowest ? under : over >= GAP ? over : Math.max(GAP, lowest),
      });
    };
    put();
    // Another month has more weeks, a new note one line more.
    const watch = typeof ResizeObserver === 'undefined' || !box.current ? null : new ResizeObserver(put);
    if (box.current) watch?.observe(box.current);
    window.addEventListener('resize', put);
    return () => {
      watch?.disconnect();
      window.removeEventListener('resize', put);
    };
  }, [wide, anchor, side]);
  return (
    <div className={wide ? styles.around : `${styles.around} ${styles.dark}`} onClick={(e) => e.target === e.currentTarget && !begun && onClose()}>
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={styles.card} style={wide ? { position: 'absolute', visibility: place ? undefined : 'hidden', ...place } : undefined}>
        {head ? (
          <div className={styles.head}>
            <h2 className={styles.title}>{title}</h2>
            {count ? <span className={styles.count}>{count}</span> : null}
            <button type="button" className={styles.close} aria-label={close} onClick={onClose}>
              <Icon path={ICON.close} size={18} strokeWidth={2.2} />
            </button>
          </div>
        ) : null}
        {children}
      </section>
    </div>
  );
}
