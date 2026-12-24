import { useLayoutEffect } from 'react';

let open = 0;

/**
 * Owner rule 24/12/2026, whole product: while a card, question or sheet is open (aria-modal), the page behind it does not
 * scroll; it scrolls again when the last one is closed. Every component with aria-modal calls this (lib/scroll-lock.spec.ts).
 */
export function useScrollLock(on = true): void {
  useLayoutEffect(() => {
    if (!on) return;
    const { style, clientWidth } = document.documentElement;
    if (open === 0) {
      // A computer's scrollbar goes away: its width stays free, so the page behind does not jump.
      const bar = window.innerWidth - clientWidth;
      style.overflow = 'hidden';
      if (bar > 0) style.paddingRight = `${bar}px`;
    }
    open += 1;
    return () => {
      open -= 1;
      if (open > 0) return;
      style.overflow = '';
      style.paddingRight = '';
    };
  }, [on]);
}
