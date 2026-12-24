'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { useBackCloses } from '../../../lib/unfinished';
import { useScrollLock } from '../../../lib/useScrollLock';
import styles from './Media.module.css';
import type { ListingFile } from './property-types';

/** One photo, big, in the middle of the screen; the arrows (also of the keyboard) go to the next one. Back closes it. */
export function PhotoCard({ photos, at, onAt, onClose, children }: { photos: readonly ListingFile[]; at: number; onAt: (at: number) => void; onClose: () => void; /** What can be done with it. */ children?: ReactNode }) {
  const { messages } = usePreferences();
  const t = messages.property.files;
  const box = useRef<HTMLElement>(null);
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
  const name = fill(t.photoOf, { n: at + 1 });
  const arrow = (to: number, label: string, path: string, side: string) =>
    photos[to] ? (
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
          <button type="button" className={styles.close} aria-label={messages.common.close} onClick={onClose}>
            <Icon path={ICON.close} size={20} strokeWidth={2.2} />
          </button>
        </div>
        <div className={styles.stage}>
          {/* Our own files behind short links: the image service of Next.js must not keep them. */}
          <img key={photo.id} src={photo.url} alt={name} width={photo.width ?? undefined} height={photo.height ?? undefined} />
          {arrow(at - 1, t.before, ICON.chevronLeft, styles.toLeft ?? '')}
          {arrow(at + 1, t.after, ICON.chevronRight, styles.toRight ?? '')}
        </div>
        {children}
      </section>
    </div>
  );
}
