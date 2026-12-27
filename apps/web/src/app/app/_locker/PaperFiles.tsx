'use client';

import type { ReactNode } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { sizeOfFile } from '../../../lib/money';
import { PICTURES } from '../_property/MediaBlocks';
import type { PaperFile } from './locker-types';
import styles from './Locker.module.css';

export const PAPER = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h4';

/** The files of one paper: a tap opens one. `extra`: what else can be done with it. */
export function PaperFiles({ files, onOpen, extra }: { files: PaperFile[]; onOpen: (file: PaperFile) => Promise<void>; extra?: (file: PaperFile) => ReactNode }) {
  const { locker: t, project } = usePreferences().messages;
  return (
    <ul className={styles.files}>
      {files.map((f) => (
        <li key={f.id}>
          <button type="button" className={styles.file} aria-label={`${t.open}: ${project.papers.names[f.paper]}, ${t[f.kind === 'PDF' ? 'pdf' : 'photo']}, ${dateText(f.at)}`} onClick={() => void onOpen(f)}>
            <Icon path={f.kind === 'PDF' ? PAPER : PICTURES} size={20} strokeWidth={1.7} />
            <span>
              <b>{t[f.kind === 'PDF' ? 'pdf' : 'photo']}</b>
              <small>
                {dateText(f.at)} · {sizeOfFile(f.bytes)}
              </small>
            </span>
            <em>{t.open}</em>
          </button>
          {extra?.(f)}
        </li>
      ))}
    </ul>
  );
}
