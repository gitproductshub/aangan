'use client';

import { type ReactNode, useId, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import styles from './Property.module.css';

/** One subject of "Add property" in a card of its own: the question on top, a red star where the answer is needed (owner, 25/12/2026). */
export function Ask({ title, star, region, side, children }: { title: string; star?: boolean; /** A part of the page of its own (photos), not one question. */ region?: boolean; /** Right of the heading, small. */ side?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className={`${styles.card} ${styles.question}`} aria-labelledby={region ? id : undefined}>
      <div className={styles.askHead}>
        <h3 id={id} className={styles.askTitle}>
          {title}
          {star ? <Star /> : null}
        </h3>
        {side}
      </div>
      <div className={styles.askBody}>{children}</div>
    </section>
  );
}
export const Star = () => (
  <span className={styles.star} aria-hidden="true">
    *
  </span>
);

/** "More information (not necessary)": everything that may be left out, closed until it is tapped. */
export function MoreBox({ filled, children }: { /** So many are answered. */ filled: number; children: ReactNode }) {
  const t = usePreferences().messages.property;
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={styles.moreBox}>
      <button type="button" className={`${styles.card} ${styles.moreHead}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className={styles.moreText}>
          <b>{t.more}</b>
          <span>{t.moreSub}</span>
        </span>
        {filled > 0 ? <span className={styles.filled}>{fill(t.filledIn, { n: filled })}</span> : null}
        <span className={styles.moreMark} data-open={open || undefined}>
          <Icon path={ICON.chevronDown} size={18} strokeWidth={2.4} />
        </span>
      </button>
      <div id={id} className={styles.moreCards} hidden={!open}>
        {open ? children : null}
      </div>
    </div>
  );
}
