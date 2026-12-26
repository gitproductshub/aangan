'use client';

import { type MouseEvent, type ReactNode, type TouchEvent, useEffect, useRef, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { useBackCloses } from '../../../lib/unfinished';
import { useScrollLock } from '../../../lib/useScrollLock';
import styles from './Media.module.css';
import type { KeptFile } from './property-types';

const ZOOM_IN = 'M10 17a7 7 0 1 0 0-14a7 7 0 0 0 0 14zM21 21l-6-6M7 10h6M10 7v6';
const ZOOM_OUT = 'M10 17a7 7 0 1 0 0-14a7 7 0 0 0 0 14zM21 21l-6-6M7 10h6';

/** One photo, big, in the middle of the screen; the arrows (also of the keyboard) go to the next one. Back closes it. */
export function PhotoCard({ photos, at, onAt, onClose, zoom, children }: { photos: readonly Pick<KeptFile<string>, 'id' | 'url' | 'width' | 'height'>[]; at: number; onAt: (at: number) => void; onClose: () => void; /** A swipe goes to the next one, a tap makes it bigger: the names of its button. */ zoom?: { more: string; less: string }; /** What can be done with it. */ children?: ReactNode }) {
  const { messages } = usePreferences();
  const t = messages.property.files;
  const box = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const finger = useRef<number | null>(null);
  // Which one is big, so the next one starts small again.
  const [big, setBig] = useState<number | null>(null);
  useScrollLock();
  useBackCloses(true, onClose);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => opener?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && at > 0) onAt(at - 1);
      if (e.key === 'ArrowRight' && at < photos.length - 1) onAt(at + 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [at, onAt, onClose, photos.length]);
  const photo = photos[at];
  if (!photo) return null;
  const isBig = big === at;
  /** Bigger, around the place that was tapped. */
  const turn = (e: MouseEvent<HTMLElement>) => {
    const place = e.currentTarget.getBoundingClientRect();
    const [x, y] = e.currentTarget instanceof HTMLImageElement ? [(e.clientX - place.left) / place.width, (e.clientY - place.top) / place.height] : [0.5, 0.5];
    setBig(isBig ? null : at);
    requestAnimationFrame(() => stage.current?.scrollTo((stage.current.scrollWidth - stage.current.clientWidth) * x, (stage.current.scrollHeight - stage.current.clientHeight) * y));
  };
  const swipe = (e: TouchEvent) => {
    const from = finger.current;
    finger.current = null;
    const far = from === null ? 0 : (e.changedTouches[0]?.clientX ?? from) - from;
    if (isBig || Math.abs(far) < 45) return;
    const to = far < 0 ? at + 1 : at - 1;
    if (photos[to]) onAt(to);
  };
  const name = fill(t.photoOf, { n: at + 1 });
  const arrow = (to: number, label: string, path: string, side: string) =>
    photos[to] && !isBig ? (
      <button type="button" className={`${styles.arrow} ${side}`} aria-label={label} onClick={() => onAt(to)}>
        <Icon path={path} size={22} strokeWidth={2.4} />
      </button>
    ) : null;
  return (
    <div className={styles.backdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={name} className={styles.photoCard}>
        <div className={styles.photoHead}>
          <b>
            {at + 1} / {photos.length}
          </b>
          {zoom ? (
            <button type="button" className={`${styles.close} ${styles.bigger}`} aria-label={isBig ? zoom.less : zoom.more} aria-pressed={isBig} onClick={turn}>
              <Icon path={isBig ? ZOOM_OUT : ZOOM_IN} size={20} strokeWidth={2.2} />
            </button>
          ) : null}
          <button type="button" className={styles.close} aria-label={messages.common.close} onClick={onClose}>
            <Icon path={ICON.close} size={20} strokeWidth={2.2} />
          </button>
        </div>
        <div
          ref={stage}
          className={isBig ? `${styles.stage} ${styles.isBig}` : styles.stage}
          {...(zoom ? { onTouchStart: (e: TouchEvent) => (finger.current = e.touches.length === 1 ? (e.touches[0]?.clientX ?? null) : null), onTouchEnd: swipe } : {})}
        >
          {/* Our own files behind short links: the image service of Next.js must not keep them. */}
          <img key={photo.id} src={photo.url} alt={name} width={photo.width ?? undefined} height={photo.height ?? undefined} {...(zoom ? { className: styles.canZoom, onClick: turn } : {})} />
          {arrow(at - 1, t.before, ICON.chevronLeft, styles.toLeft ?? '')}
          {arrow(at + 1, t.after, ICON.chevronRight, styles.toRight ?? '')}
        </div>
        {children}
      </section>
    </div>
  );
}
