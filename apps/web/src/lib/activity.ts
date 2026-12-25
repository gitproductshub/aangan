/**
 * Is a person really using this screen? (Super Admin and staff are locked after 30 minutes without use, Phase 2.9.)
 * The screen also asks the server things by itself (30-second check, live events, list refresh); that is not use.
 * A tap, a key, typing, scrolling, opening the page or coming back to it is use.
 */
const ACTIVE_MS = 60_000;
const SIGNS = ['pointerdown', 'click', 'keydown', 'input', 'wheel', 'touchmove'] as const;

let lastSign = Date.now();
const sign = () => {
  lastSign = Date.now();
};

if (typeof window !== 'undefined') {
  // Capture: noted before any screen's own handler sends a request.
  for (const name of SIGNS) window.addEventListener(name, sign, { capture: true, passive: true });
  window.addEventListener('focus', sign, { capture: true });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sign(), { capture: true });
}

/** Did the person do something on this screen in the last minute? */
export function personActive(): boolean {
  return Date.now() - lastSign < ACTIVE_MS;
}

/** Super Admin / staff: so long without use and the server locks the login (SESSION_RULES.adminIdleMs). */
export const LOCK_AFTER_MS = 30 * 60_000;

/** Nothing was done here for so long that the login should be locked now: time to ask. */
export function longIdle(): boolean {
  return Date.now() - lastSign >= LOCK_AFTER_MS;
}
