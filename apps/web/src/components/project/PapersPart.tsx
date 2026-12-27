'use client';

import type { LockerPaper } from '@aangan/validation';
import type { ReactNode } from 'react';
import { Icon } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import styles from './PapersPart.module.css';

const LOCK = 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4';

/** "7/12 is there" (P3 Document locker; Phase 7.6): which papers the company has, never the papers. `children`: the way to ask for them. */
export function PapersPart({ papers, children }: { papers: LockerPaper[]; children?: ReactNode }) {
  const t = usePreferences().messages.project.papers;
  return (
    <div className={styles.part}>
      <ul className={styles.list}>
        {papers.map((paper) => (
          <li key={paper}>
            <span aria-hidden="true">
              <Icon path={LOCK} size={18} strokeWidth={1.9} />
            </span>
            <b>{t.names[paper]}</b>
            <small>{t.there}</small>
          </li>
        ))}
      </ul>
      <p className={styles.note}>{t.note}</p>
      {children}
    </div>
  );
}
