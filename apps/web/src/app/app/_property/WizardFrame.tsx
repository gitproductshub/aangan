'use client';

import type { ListingKind, ListingStep } from '@aangan/validation';
import { type ReactNode, useEffect, useRef } from 'react';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import guide from '../_customer/Guide.module.css';
import styles from './Property.module.css';
import { wordsFor } from './property-types';

/** One step of "Add property": which step, one question, big buttons in reach (the look of the first-time questions). */
export function WizardFrame({
  kind,
  step,
  steps,
  close,
  busy = false,
  onClose,
  state,
  children,
  aside,
  buttons,
}: {
  /** The words of the questions depend on it. */
  kind: ListingKind;
  step: ListingStep;
  steps: readonly ListingStep[];
  close: string;
  busy?: boolean;
  onClose: () => void;
  /** "Saved". */
  state?: ReactNode;
  children: ReactNode;
  /** Beside it on a computer. */
  aside: ReactNode;
  buttons?: ReactNode;
}) {
  const messages = useMessages();
  const [title, sub] = wordsFor(messages.property, kind).steps[step];
  const at = steps.indexOf(step) + 1;
  // The next question starts at its title, also for a screen reader.
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);
  return (
    <div className={styles.wizard}>
      <section className={`${guide.guide} ${styles.form}`} aria-label={title}>
        <div className={guide.top}>
          <span className={guide.count}>{fill(messages.customer.step, { n: at, total: steps.length })}</span>
          <span className={styles.topRight}>
            {state}
            <button type="button" className={guide.skip} disabled={busy} onClick={onClose}>
              {close}
            </button>
          </span>
        </div>
        <div className={guide.bar} style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }} aria-hidden="true">
          {steps.map((s, i) => (
            <span key={s} className={i < at ? guide.full : undefined} />
          ))}
        </div>
        <h2 ref={heading} tabIndex={-1} className={guide.title}>
          {title}
        </h2>
        <p className={guide.sub}>{sub}</p>
        {children}
        {buttons ? <div className={guide.buttons}>{buttons}</div> : null}
      </section>
      <aside className={styles.aside}>{aside}</aside>
    </div>
  );
}
