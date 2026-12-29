'use client';

import { LIMITS } from '@aangan/validation';
import { useRef } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { PICTURES } from '../../../lib/page-icons';
import styles from './Support.module.css';
import type { usePictures } from './usePictures';

/** "Add a picture": the chosen ones small beside it, each can go again. */
export function PictureRow({ pictures: all, disabled }: { pictures: ReturnType<typeof usePictures>; disabled: boolean }) {
  const t = useMessages().support;
  const input = useRef<HTMLInputElement>(null);
  const { pictures, add, remove } = all;
  return (
    <div>
      <div className={styles.pictures}>
        {pictures.map(({ key, url }, i) => (
          <span key={key} className={styles.small}>
            <img src={url} alt={fill(t.pictureOf, { n: i + 1 })} />
            <button type="button" aria-label={fill(t.pictureOff, { n: i + 1 })} disabled={disabled} onClick={() => remove(key)}>
              <Icon path={ICON.close} size={14} strokeWidth={2.6} />
            </button>
          </span>
        ))}
        {pictures.length < LIMITS.ticketFiles ? (
          <button type="button" className={styles.addPicture} disabled={disabled} onClick={() => input.current?.click()}>
            <Icon path={PICTURES} size={20} strokeWidth={1.9} />
            {t.picture}
          </button>
        ) : null}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label={t.picture}
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = '';
        }}
      />
      <p className={styles.hint}>{fill(t.pictureHint, { n: LIMITS.ticketFiles })}</p>
    </div>
  );
}
