'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePreferences } from './PreferencesProvider';
import styles from './Toast.module.css';

export const TOAST_MS = 2600;
/** Time to read it and to tap "Undo"; the server gives it some minutes. */
const UNDO_TOAST_MS = 8000;

/** `undo`: takes back what was just done. */
type Show = (text: string, undo?: () => void) => void;
const Ctx = createContext<Show | null>(null);

/** Short message at the bottom of the screen, e.g. "Saved". Read out by screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const t = usePreferences().messages.common;
  const [shown, setShown] = useState<{ text: string; undo?: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = useCallback<Show>((text, undo) => {
    clearTimeout(timer.current);
    setShown({ text, undo });
    timer.current = setTimeout(() => setShown(null), undo ? UNDO_TOAST_MS : TOAST_MS);
  }, []);
  const undo = shown?.undo;

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Ctx.Provider value={show}>
      {children}
      <div role="status" aria-live="polite">
        {shown ? (
          <div className={undo ? `${styles.toast} ${styles.withUndo}` : styles.toast}>
            {shown.text}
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
