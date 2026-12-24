'use client';

import { useEffect, useRef } from 'react';
import { useScrollLock } from '../lib/useScrollLock';
import { Button } from './Button';
import styles from './ConfirmDialog.module.css';

/**
 * A yes / no question (owner rule 17 Dec: Back during the two-step check asks first). The safe answer ("stay") is the
 * big main button and has the focus; Escape also means "stay".
 */
export function ConfirmDialog({
  title,
  sub,
  stay,
  leave,
  onStay,
  onLeave,
}: {
  title: string;
  sub: string;
  stay: string;
  leave: string;
  onStay: () => void;
  onLeave: () => void;
}) {
  const actions = useRef<HTMLDivElement>(null);
  useScrollLock();

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    actions.current?.querySelector('button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      // Only the question goes; the card under it does not hear this Escape.
      e.stopPropagation();
      onStay();
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      opener?.focus();
    };
  }, [onStay]);

  return (
    <div className={styles.backdrop}>
      <section role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-sub" className={styles.dialog}>
        <h2 id="confirm-title" className={styles.title}>{title}</h2>
        <p id="confirm-sub" className={styles.sub}>{sub}</p>
        <div ref={actions} className={styles.actions}>
          <Button fullWidth onClick={onStay}>{stay}</Button>
          <Button variant="outline" fullWidth onClick={onLeave}>{leave}</Button>
        </div>
      </section>
    </div>
  );
}
