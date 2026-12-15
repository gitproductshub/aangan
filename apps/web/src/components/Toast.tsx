'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './Toast.module.css';

export const TOAST_MS = 2600;

const Ctx = createContext<((text: string) => void) | null>(null);

/** Short message at the bottom of the screen, e.g. "Saved". Read out by screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = useCallback((next: string) => {
    clearTimeout(timer.current);
    setText(next);
    timer.current = setTimeout(() => setText(null), TOAST_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Ctx.Provider value={show}>
      {children}
      <div role="status" aria-live="polite">
        {text ? <div className={styles.toast}>{text}</div> : null}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): (text: string) => void {
  const show = useContext(Ctx);
  if (!show) throw new Error('useToast must be used inside <ToastProvider>');
  return show;
}
