/**
 * Is a person really using this screen? (V5-24: Super Admin and staff are logged out after 30 minutes without use.)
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
