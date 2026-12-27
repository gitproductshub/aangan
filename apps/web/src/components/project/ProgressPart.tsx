'use client';

import type { ProjectWork, WorkState } from '@aangan/validation';
import { fill } from '../../i18n/config';
import { dayDate } from '../../lib/date';
import { Icon } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import styles from './ProgressPart.module.css';

/** How far a developer's project is (apps/api/src/projects/project-progress.ts). */
export interface Progress {
  percent: number;
  works: { work: ProjectWork; state: WorkState }[];
  day: string;
  before: { day: string; percent: number }[];
}
const TICK = 'M5 12l5 5l10-10';
export const PROGRESS_ICON = 'M4 20h16M6 20v-6h3v6M11 20V9h3v11M16 20V4h3v16';

/** "Project progress update" (P3; Phase 7.5): one number, the kinds of work with what is done, and how it went. */
export function ProgressPart({ progress }: { progress: Progress }) {
  const { project } = usePreferences().messages;
  const t = project.progress;
  const { percent, works, day, before } = progress;
  return (
    <div className={styles.part}>
      <p className={styles.big}>
        <b>{percent}%</b>
        {percent === 100 ? t.all : t.done}
        <small>{fill(t.on, { d: dayDate(day) })}</small>
      </p>
      <div className={styles.bar} role="img" aria-label={`${percent}% ${t.done}`}>
        <i style={{ width: `${percent}%` }} />
      </div>
      {works.length ? (
        <ul className={styles.works}>
          {works.map(({ work, state }) => (
            <li key={work} data-state={state}>
              <span aria-hidden="true">{state === 'DONE' ? <Icon path={TICK} size={14} strokeWidth={3} /> : null}</span>
              <b>{t.works[work]}</b>
              <em>{t.states[state]}</em>
            </li>
          ))}
        </ul>
      ) : null}
      {before.length ? (
        <p className={styles.before}>
          <b>{t.before}</b>
          {before.map((b) => (
            <span key={b.day}>
              {dayDate(b.day)}: {b.percent}%
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}
