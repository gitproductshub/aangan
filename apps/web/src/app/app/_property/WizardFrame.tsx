'use client';

import type { ListingKind, ListingStep } from '@aangan/validation';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import guide from '../_customer/Guide.module.css';
import { Star } from './Ask';
import { HelpCard } from './HelpCard';
import styles from './Property.module.css';
import { wordsFor } from './property-types';

/**
 * One step of "Add property". The first step is one card with pictures. From the second on (owner, 25/12/2026) every subject has a small
 * card of its own; what is still missing and the buttons stand in a card at the end, in reach of the thumb.
 */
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
  left,
  notes,
  error,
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
  const [title, sub] = wordsFor(t, kind).steps[step];
  const at = steps.indexOf(step) + 1;
  const [help, setHelp] = useState(false);
  // The next question starts at its title, also for a screen reader.
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);
  // The first step is full of pictures; in the last two nothing has a star.
  const listed = !['type', 'media', 'words'].includes(step);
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
        <button type="button" className={styles.helpButton} aria-label={t.help} aria-haspopup="dialog" onClick={() => setHelp(true)}>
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
    </>
  );
  const why = left ? (
    <OneLine className={styles.leftLine} role="status">
      {left}
    </OneLine>
  ) : null;
  return (
    <div className={styles.wizard}>
      {step === 'type' ? (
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
          <Foot>
            {error}
            {why}
            <div className={styles.footButtons}>{buttons}</div>
          </Foot>
        </section>
      )}
      <aside className={styles.aside}>{aside}</aside>
      {help ? <HelpCard kind={kind} step={step} onClose={() => setHelp(false)} /> : null}
    </div>
  );
}

/** On a phone it stands on the bottom bar; the arrow "back to top" then stands above it (BackToTop.module.css). */
function Foot({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const foot = box.current;
    const root = document.documentElement;
    if (!foot || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => root.style.setProperty('--footRoom', `${foot.offsetHeight + 16}px`));
    watch.observe(foot);
    root.dataset.foot = '';
    return () => {
      watch.disconnect();
      delete root.dataset.foot;
      root.style.removeProperty('--footRoom');
    };
  }, []);
  return (
    <div ref={box} className={`${styles.card} ${styles.foot}`}>
      {children}
    </div>
  );
}
