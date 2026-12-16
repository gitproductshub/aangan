import { useEffect, useRef } from 'react';

/** No tap, key or scroll for this long: the half-filled card is cleared (owner, 16 Dec). */
const IDLE_CLEAR_MS = 2 * 60_000;
/** After "Send code" the member may be in the mail app: the card waits at least as long as the code lives. */
const CODE_LIFE_MS = 5 * 60_000;

const ACTIVITY = ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart', 'scroll'] as const;

/**
 * Clears a login / registration card that was left half-filled (owner, 16 Dec: an email typed and left must not stay
 * for hours). `active` = something is filled in; `codeSentAt` = when a code was emailed (null = none). Checked every
 * few seconds and when the tab comes back (a background tab's timers are slowed down).
 */
export function useIdleClear(active: boolean, codeSentAt: number | null, clear: () => void): void {
  const last = useRef(0);
  const clearRef = useRef(clear);
  useEffect(() => {
    clearRef.current = clear;
  });

  useEffect(() => {
    if (!active) return;
    last.current = Date.now();
    const mark = () => {
      last.current = Date.now();
    };
    const check = () => {
      const until = Math.max(last.current + IDLE_CLEAR_MS, codeSentAt === null ? 0 : codeSentAt + CODE_LIFE_MS);
      if (Date.now() < until) return;
      // Close the keyboard / the browser's suggestion list on the field that was in use.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      clearRef.current();
    };
    for (const e of ACTIVITY) window.addEventListener(e, mark, { capture: true, passive: true });
    document.addEventListener('visibilitychange', check);
    const id = window.setInterval(check, 5_000);
    return () => {
      for (const e of ACTIVITY) window.removeEventListener(e, mark, { capture: true });
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(id);
    };
  }, [active, codeSentAt]);
}
