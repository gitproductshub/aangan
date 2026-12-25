'use client';

import { useCallback, useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { PhotoCard } from '../../app/_property/PhotoCard';
import { photosOf } from '../../app/_property/property-types';
import styles from './Property.module.css';
import { kindIcon } from './site-icons';
import { SitePhoto } from './SitePhoto';
import type { SiteProperty } from './site-types';

const PLAY = 'M7 4v16l13-8z';
const ICON_PHOTO = 'M4 5h16v14H4zM4 16l5-5l4 4l3-3l4 4M15 9h.01';

/** The big picture, to swipe, and three small ones under it: the next photos and the video (Website-LOCKED.dc.html). A tap opens a photo big. */
export function SitePhotos({ listing }: { listing: SiteProperty }) {
  const { messages, lite } = usePreferences();
  const { files: t } = messages.property;
  const { one } = messages.site;
  const [open, setOpen] = useState<number | null>(null);
  const [seen, setSeen] = useState(1);
  const [film, setFilm] = useState(false);
  const close = useCallback(() => setOpen(null), []);
  const photos = photosOf(listing);
  const video = listing.files.find((f) => f.kind === 'VIDEO');
  const small = photos.slice(1, video ? 3 : 4);
  const rest = photos.length - 1 - small.length;
  return (
    <div>
      <div className={styles.big}>
        {film && video ? (
          <video src={video.url} controls autoPlay playsInline aria-label={t.video} />
        ) : photos.length ? (
          <>
            <ul className={styles.shots} aria-label={t.photos} onScroll={(e) => setSeen(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth) + 1)}>
              {photos.map((p, i) => (
                <li key={p.id}>
                  <button type="button" aria-label={fill(t.photoOf, { n: i + 1 })} onClick={() => setOpen(i)}>
                    <SitePhoto src={lite ? (p.small ?? p.url) : p.url} first={i === 0} />
                  </button>
                </li>
              ))}
            </ul>
            {photos.length > 1 ? (
              <span className={styles.howMany} aria-hidden="true">
                {seen} / {photos.length}
              </span>
            ) : null}
          </>
        ) : (
          <Icon path={kindIcon(listing.typeId, listing.form)} size={64} strokeWidth={1.4} />
        )}
      </div>
      {small.length || video ? (
        <div className={styles.small}>
          {small.map((p, i) => (
            <button key={p.id} type="button" aria-label={fill(t.photoOf, { n: i + 2 })} onClick={() => setOpen(i + 1)}>
              <SitePhoto src={p.small ?? p.url} />
              {rest > 0 && i === small.length - 1 ? <span>+{rest}</span> : null}
            </button>
          ))}
          {video ? (
            <button type="button" aria-pressed={film} onClick={() => setFilm((on) => !on)}>
              <Icon path={film && photos[0] ? ICON_PHOTO : PLAY} size={22} />
              {film ? t.photos : t.video}
            </button>
          ) : null}
        </div>
      ) : null}
      {open !== null ? <PhotoCard photos={photos} at={open} onAt={setOpen} onClose={close} zoom={{ more: one.zoomIn, less: one.zoomOut }} /> : null}
    </div>
  );
}
