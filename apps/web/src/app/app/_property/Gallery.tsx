'use client';

import { useCallback, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import styles from './Media.module.css';
import { PhotoCard } from './PhotoCard';
import type { ListingFile } from './property-types';

/** The photos of a property: on a phone one beside the other to swipe, on a computer the cover big and two more; a tap opens them big. Lite mode: the small ones until then. */
export function Gallery({ photos }: { photos: readonly ListingFile[] }) {
  const { messages, lite } = usePreferences();
  const t = messages.property.files;
  const [open, setOpen] = useState<number | null>(null);
  const [seen, setSeen] = useState(1);
  const close = useCallback(() => setOpen(null), []);
  return (
    <div className={styles.gallery}>
      <ul className={styles.shots} aria-label={t.photos} onScroll={(e) => setSeen(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth) + 1)}>
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" className={styles.shot} aria-label={fill(t.photoOf, { n: i + 1 })} onClick={() => setOpen(i)}>
              <img src={lite ? (p.small ?? p.url) : p.url} alt="" loading={i === 0 ? undefined : 'lazy'} />
              {i === 2 && photos.length > 3 ? <span className={styles.more}>+{photos.length - 3}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {photos.length > 1 ? (
        <span className={styles.howMany} aria-hidden="true">
          {seen} / {photos.length}
        </span>
      ) : null}
      {open !== null ? <PhotoCard photos={photos} at={open} onAt={setOpen} onClose={close} /> : null}
    </div>
  );
}
