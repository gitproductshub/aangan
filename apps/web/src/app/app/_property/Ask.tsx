'use client';

import { type ReactNode, useId } from 'react';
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
