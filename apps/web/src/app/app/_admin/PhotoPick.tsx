'use client';

import { type ReactNode, useRef } from 'react';
import { smallPhoto } from '../../../lib/shrink';
import styles from './Banners.module.css';

export interface ChosenPhoto {
  body: Blob;
  url: string;
}
/** One photo in a dialog: made small at once, so he sees what goes up. It is sent only with Save. */
export function PhotoPick({ picture, empty, words: t, onChoose, first = true, children }: { picture: string | null | undefined; /** The icon while there is none. */ empty: ReactNode; words: { photoNext: string; photoAdd: string; photoHelp: string }; onChoose: (photo: ChosenPhoto) => void; /** The dialog opens with the focus on it. */ first?: boolean; children?: ReactNode }) {
  const box = useRef<HTMLInputElement>(null);
  const choose = async (file: File) => {
    const body = await smallPhoto(file);
    const reader = new FileReader();
    reader.onload = () => onChoose({ body, url: String(reader.result) });
    reader.readAsDataURL(body);
  };
  return (
    <div className={styles.photoRow}>
      <span className={styles.formThumb}>{picture ? <img src={picture} alt="" className={styles.thumb} /> : empty}</span>
      <div>
        <button type="button" data-first={first ? '' : undefined} onClick={() => box.current?.click()}>
          {picture ? t.photoNext : t.photoAdd}
        </button>
        {children}
        <p>{t.photoHelp}</p>
      </div>
      <input
        ref={box}
        type="file"
        accept="image/*"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // The same file may be chosen again.
          e.target.value = '';
          if (file) void choose(file);
        }}
      />
    </div>
  );
}
