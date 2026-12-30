'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CLOSED_EVENT, type ClosedNow, WORD_EVENT } from '../lib/closed-now';
import { OneLineText } from './OneLine';
import { usePreferences } from './PreferencesProvider';
import styles from './Toast.module.css';

export const TOAST_MS = 2600;
/** Time to read it and to tap "Undo"; the server gives it some minutes. */
const UNDO_TOAST_MS = 8000;
const WORD_FIRST_MS = 1000;

/** What happened; with `name` the message is about a person: "Rameshbhai Patel: Blocked". */
type Said = string | { name: string; text: string };
/** `undo`: takes back what was just done. */
type Show = (said: Said, undo?: () => void) => void;
const Ctx = createContext<Show | null>(null);

/**
 * Short message at the bottom of the screen, e.g. "Saved". Read out by screen readers. Always ONE line, on every screen and in every language
 * (owner rule 26/12/2026): keep the texts short (e2e/tests/toast.spec.ts measures them); one that is still too wide gets a little smaller; of
 * a long name only the name is cut, never what happened.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const t = usePreferences().messages.common;
  const [shown, setShown] = useState<{ said: Said; undo?: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Which word is not allowed: the form's own "it did not work", a moment later, does not cover it. */
  const word = useRef(0);

  const show = useCallback<Show>((said, undo) => {
    if (Date.now() < word.current) return;
    clearTimeout(timer.current);
    setShown({ said, undo });
    timer.current = setTimeout(() => setShown(null), undo ? UNDO_TOAST_MS : TOAST_MS);
  }, []);
  const undo = shown?.undo;

  useEffect(() => () => clearTimeout(timer.current), []);
  // Something is closed for everybody just now: said on every screen in the same way.
  useEffect(() => {
    const closed = (e: Event) => show(t.closedNow[(e as CustomEvent<ClosedNow>).detail]);
    const refused = (e: Event) => {
      word.current = 0;
      show({ name: (e as CustomEvent<string>).detail, text: t.wordNot });
      word.current = Date.now() + WORD_FIRST_MS;
    };
    window.addEventListener(CLOSED_EVENT, closed);
    window.addEventListener(WORD_EVENT, refused);
    return () => {
      window.removeEventListener(CLOSED_EVENT, closed);
      window.removeEventListener(WORD_EVENT, refused);
    };
  }, [show, t]);

  return (
    <Ctx.Provider value={show}>
      {children}
      <div role="status" aria-live="polite">
        {shown ? (
          <div className={undo ? `${styles.toast} ${styles.withUndo}` : styles.toast}>
            {typeof shown.said === 'string' ? (
              <OneLineText className={styles.text}>{shown.said}</OneLineText>
            ) : (
              <>
                <span className={styles.name}>{shown.said.name}</span>
                <span className={styles.what}>: {shown.said.text}</span>
              </>
            )}
            {undo ? (
              <button
                type="button"
                className={styles.undo}
                onClick={() => {
                  clearTimeout(timer.current);
                  setShown(null);
                  undo();
                }}
              >
                {t.undo}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): Show {
  const show = useContext(Ctx);
  if (!show) throw new Error('useToast must be used inside <ToastProvider>');
  return show;
}
