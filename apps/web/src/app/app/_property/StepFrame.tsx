'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import guide from '../_customer/Guide.module.css';
import { Star } from './Ask';
import styles from './Property.module.css';

/**
 * One step of "Add property" or "Add project". The first step is one card with pictures. From the second on (owner, 25/12/2026) every subject has a small
 * card of its own; what is still missing and the buttons stand in a card at the end of the page and never over a question.
 */
export function StepFrame<Step extends string>({
  words: [title = '', sub],
  help,
  first = false,
  listed = true,
  step,
  steps,
  close,
  busy = false,
  onClose,
  state,
  who,
  children,
  aside,
  left,
  notes,
  error,
  buttons,
}: {
  /** The question of this step, and a line under it. */
  words: readonly string[];
  /** The card behind the "?". */
  help: (onClose: () => void) => ReactNode;
  /** One card with pictures. */
  first?: boolean;
  /** Something in it has a star. */
  listed?: boolean;
  step: Step;
  steps: readonly Step[];
  close: string;
  busy?: boolean;
  onClose: () => void;
  /** "Saved". */
  state?: ReactNode;
  /** For whom it is, when somebody else writes it. */
  who?: ReactNode;
  children: ReactNode;
  /** Beside it on a computer. */
  aside: ReactNode;
  /** Why the button is off: one line. */
  left?: string | null;
  /** What to know: on the first step on top, later over the buttons. */
  notes?: ReactNode;
  /** What went wrong, at the buttons. */
  error?: ReactNode;
  buttons?: ReactNode;
}) {
  const messages = useMessages();
  const t = messages.property;
  const at = steps.indexOf(step) + 1;
  const [helping, setHelping] = useState(false);
  // The next question starts at its title, also for a screen reader.
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);
  const top = (
    <>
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
      <div className={styles.titleRow}>
        <h2 ref={heading} tabIndex={-1} className={guide.title}>
          {title}
        </h2>
        <button type="button" className={styles.helpButton} aria-label={t.help} aria-haspopup="dialog" onClick={() => setHelping(true)}>
          <span aria-hidden="true">?</span>
        </button>
      </div>
      <div className={styles.subRow}>
        <p className={guide.sub}>{sub}</p>
        {listed ? (
          <span className={styles.legend}>
            <Star /> = {t.needed}
          </span>
        ) : null}
      </div>
      {who}
    </>
  );
  const why = left ? (
    <OneLine className={styles.leftLine} role="status">
      {left}
    </OneLine>
  ) : null;
  return (
    <div className={styles.wizard}>
      {first ? (
        <section className={`${guide.guide} ${styles.form}`} aria-label={title}>
          {top}
          {notes}
          {children}
          {error}
          {why}
          {buttons ? <div className={guide.buttons}>{buttons}</div> : null}
        </section>
      ) : (
        <section className={`${styles.form} ${styles.steps}`} aria-label={title}>
          <div className={`${styles.card} ${styles.stepHead}`}>{top}</div>
          {children}
          {notes}
          <div className={`${styles.card} ${styles.foot}`}>
            {error}
            {why}
            <div className={styles.footButtons}>{buttons}</div>
          </div>
        </section>
      )}
      <aside className={styles.aside}>{aside}</aside>
      {helping ? help(() => setHelping(false)) : null}
    </div>
  );
}
